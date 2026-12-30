using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Mail;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.IdentityModel.Tokens;
using Npgsql;
using Pluma.Api;

void LoadDotEnv(string path)
{
    if (!File.Exists(path)) return;
    foreach (var raw in File.ReadAllLines(path))
    {
        var line = raw.Trim();
        if (line.Length == 0 || line.StartsWith('#')) continue;
        var idx = line.IndexOf('=');
        if (idx <= 0) continue;
        var key = line[..idx].Trim();
        var value = line[(idx + 1)..].Trim();
        if (value.Length >= 2 && ((value.StartsWith('"') && value.EndsWith('"')) || (value.StartsWith('\'') && value.EndsWith('\''))))
            value = value[1..^1];
        if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(key)))
            Environment.SetEnvironmentVariable(key, value);
    }
}

LoadDotEnv(Path.Combine(Directory.GetCurrentDirectory(), ".env"));
LoadDotEnv(Path.Combine(AppContext.BaseDirectory, ".env"));
LoadDotEnv(Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", ".env")));
LoadDotEnv(Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", ".env")));

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = 1_048_576);
var connectionString = builder.Configuration.GetConnectionString("Pluma")
    ?? throw new InvalidOperationException("Configure ConnectionStrings:Pluma with a PostgreSQL connection string.");
var jwtSecret = builder.Configuration["Jwt:Key"];
if (string.IsNullOrWhiteSpace(jwtSecret) || Encoding.UTF8.GetByteCount(jwtSecret) < 32)
    throw new InvalidOperationException("Set Jwt__Key to a random secret of at least 32 bytes.");
var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "Pluma.Api";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "Pluma.Clients";
var lifetimeMinutes = builder.Configuration.GetValue("Jwt:AccessTokenMinutes", 15);
if (lifetimeMinutes is < 5 or > 60) throw new InvalidOperationException("Jwt:AccessTokenMinutes must be between 5 and 60.");
var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret));
var allowOpenRoleRegistration = builder.Configuration.GetValue("Demo:AllowOpenRoleRegistration", false);
var registrationRoles = allowOpenRoleRegistration
    ? new[] { "student", "parent", "teacher" }
    : new[] { "student", "parent" };
var dummyPasswordHash = BCrypt.Net.BCrypt.HashPassword(Guid.NewGuid().ToString("N"), 12);
const int maxLoginFailures = 5;
const int maxLoginLockoutMinutes = 5;
var loginFailures = new ConcurrentDictionary<string, LoginFailureState>();
const int maxOtpAttempts = 5;
var exposePasswordResetOtp = builder.Environment.IsDevelopment() &&
    builder.Configuration.GetValue("Demo:ExposePasswordResetOtp", false);
var smtpHost = builder.Configuration["Smtp:Host"] ?? "";
var smtpPort = builder.Configuration.GetValue("Smtp:Port", 587);
var smtpUser = builder.Configuration["Smtp:Username"] ?? "";
var smtpPass = builder.Configuration["Smtp:Password"] ?? "";
var smtpFrom = builder.Configuration["Smtp:From"] ?? "";
var smtpSsl = builder.Configuration.GetValue("Smtp:EnableSsl", true);
var smtpConfigured = !string.IsNullOrWhiteSpace(smtpHost) && !string.IsNullOrWhiteSpace(smtpFrom);
var appPublicBaseUrl = (builder.Configuration["App:PublicBaseUrl"] ?? "").Trim().TrimEnd('/');
if (string.IsNullOrWhiteSpace(appPublicBaseUrl) && builder.Environment.IsDevelopment())
    appPublicBaseUrl = "http://localhost:5500";
var googleClientId = builder.Configuration["Google:ClientId"] ?? "";

var plumaDb = NpgsqlDataSource.Create(connectionString);
builder.Services.AddSingleton(plumaDb);
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
{
    options.MapInboundClaims = false;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidIssuer = jwtIssuer,
        ValidateAudience = true, ValidAudience = jwtAudience,
        ValidateIssuerSigningKey = true, IssuerSigningKey = signingKey,
        ValidateLifetime = true, ClockSkew = TimeSpan.FromSeconds(20),
        NameClaimType = "name", RoleClaimType = "role"
    };
    options.Events = new JwtBearerEvents
    {
        OnTokenValidated = async context =>
        {
            var sidValue = context.Principal?.FindFirstValue("sid");
            if (!Guid.TryParse(sidValue, out var sessionId))
            {
                context.Fail("Invalid session.");
                return;
            }

            await using var command = plumaDb.CreateCommand("""
                SELECT 1
                FROM auth_sessions s
                JOIN users u ON u.id=s.user_id
                JOIN schools sc ON sc.id=s.school_id
                JOIN school_memberships m ON m.school_id=s.school_id AND m.user_id=s.user_id
                WHERE s.id=@id AND s.refresh_hash IS NOT NULL
                  AND s.revoked_at IS NULL AND s.expires_at>now()
                  AND u.is_active AND u.email_verified_at IS NOT NULL
                  AND sc.status='active' AND m.status='active'
                  AND m.role=s.role
                """);
            command.Parameters.AddWithValue("id", sessionId);
            if (await command.ExecuteScalarAsync(context.HttpContext.RequestAborted) is null)
                context.Fail("Session is no longer active.");
        }
    };
});
builder.Services.AddAuthorization();
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, token) =>
    {
        context.HttpContext.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        context.HttpContext.Response.Headers.RetryAfter = "60";
        await context.HttpContext.Response.WriteAsJsonAsync(
            new { error = "Too many requests. Please wait a minute and try again." }, token);
    };
    options.AddPolicy("auth", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
});
var origins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
if (builder.Environment.IsDevelopment())
{
    origins = origins.Concat(new[]
    {
        "http://localhost:5500", "http://127.0.0.1:5500",
        "http://localhost:5501", "http://127.0.0.1:5501",
        "http://localhost:5502", "http://127.0.0.1:5502"
    }).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
}
builder.Services.AddCors(options => options.AddPolicy("Pluma", policy =>
{
    if (origins.Length > 0) policy.WithOrigins(origins).AllowAnyHeader().AllowAnyMethod();
}));

var app = builder.Build();
app.UseCors("Pluma");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
app.MapGet("/health", async (NpgsqlDataSource db, CancellationToken ct) =>
{
    try { await using var c = db.CreateCommand("SELECT 1"); await c.ExecuteScalarAsync(ct); return Results.Ok(new { status = "ok" }); }
    catch (NpgsqlException) { return Results.StatusCode(503); }
});

var auth = app.MapGroup("/api/v1/auth");

async Task<IResult> LoginAsync(LoginRequest? input, NpgsqlDataSource db, bool adminOnly, CancellationToken ct)
{
    if (input is null || !ValidEmail(input.Email) || string.IsNullOrEmpty(input.Password) ||
        Encoding.UTF8.GetByteCount(input.Password) > 72 || !ValidSlug(input.SchoolSlug)) return Results.Unauthorized();

    var emailKey = NormalizeEmail(input.Email);
    var slugKey = input.SchoolSlug.Trim().ToLowerInvariant();
    var attemptKey = slugKey + "|" + emailKey;
    var now = DateTimeOffset.UtcNow;
    if (loginFailures.TryGetValue(attemptKey, out var gate) && gate.LockedUntil > now)
        return TooManyAttempts(gate.LockedUntil - now);

    await using var command = db.CreateCommand("""
        SELECT u.id,u.name,u.password_hash,s.id,m.role,u.email_verified_at FROM users u
        JOIN school_memberships m ON m.user_id=u.id AND m.status='active'
        JOIN schools s ON s.id=m.school_id AND s.status='active'
        WHERE u.normalized_email=@email AND u.is_active AND s.slug=@slug
        """);
    command.Parameters.AddWithValue("email", emailKey); command.Parameters.AddWithValue("slug", slugKey);
    await using var reader = await command.ExecuteReaderAsync(ct);
    var found = await reader.ReadAsync(ct);
    var storedHash = found ? reader.GetString(2) : dummyPasswordHash;
    Guid userId = default; var name = ""; Guid schoolId = default; var role = ""; var emailVerified = false;
    if (found)
    {
        userId = reader.GetGuid(0); name = reader.GetString(1); schoolId = reader.GetGuid(3);
        role = reader.GetString(4); emailVerified = !reader.IsDBNull(5);
    }
    await reader.DisposeAsync();
    var passwordOk = BCrypt.Net.BCrypt.Verify(input.Password, storedHash);
    if (!found || !passwordOk)
    {
        if (loginFailures.Count > 10_000)
        {
            foreach (var entry in loginFailures)
                if (entry.Value.LastFailure < now.AddHours(-24))
                    loginFailures.TryRemove(entry.Key, out _);
        }
        var state = loginFailures.AddOrUpdate(attemptKey,
            _ => new LoginFailureState(1, 0, DateTimeOffset.MinValue, now),
            (_, old) =>
            {
                var reset = old.LastFailure < now.AddHours(-24);
                var failures = reset || old.Failures >= maxLoginFailures ? 1 : old.Failures + 1;
                var level = reset ? 0 : old.LockoutLevel;
                if (failures >= maxLoginFailures)
                {
                    level = Math.Min(maxLoginLockoutMinutes, level + 1);
                    return new LoginFailureState(failures, level, now.AddMinutes(level), now);
                }
                return new LoginFailureState(failures, level, DateTimeOffset.MinValue, now);
            });
        if (state.LockedUntil > now) return TooManyAttempts(state.LockedUntil - now);
        if (!found) return Error(404, "User doesn't exist.");
        return Error(401, "Email or password is incorrect.");
    }

    if (!emailVerified)
    {
        loginFailures.TryRemove(attemptKey, out _);
        return Results.Json(new
        {
            error = "Verify your email address before signing in.",
            verificationRequired = true
        }, statusCode: StatusCodes.Status403Forbidden);
    }

    if (adminOnly && role != "school_admin")
    {
        loginFailures.TryRemove(attemptKey, out _);
        return Error(403, "This sign-in is for school administrators only.");
    }
    if (!adminOnly && role == "school_admin")
    {
        loginFailures.TryRemove(attemptKey, out _);
        return Error(403, "Administrator accounts must use the separate Admin sign in.");
    }

    loginFailures.TryRemove(attemptKey, out _);
    var (sessionId, refreshToken) = await IssueSessionAsync(plumaDb, userId, schoolId, role, ct);
    return Results.Ok(MakeToken(userId, name, schoolId, role, sessionId, jwtIssuer, jwtAudience, signingKey, lifetimeMinutes, DateTimeOffset.UtcNow, refreshToken));
}

async Task<bool> TrySendPasswordResetAsync(string email, string name, string code, CancellationToken ct)
{
    if (string.IsNullOrWhiteSpace(smtpHost) || string.IsNullOrWhiteSpace(smtpFrom)) return false;
    try
    {
        using var message = new MailMessage(smtpFrom, email)
        {
            Subject = "Your Pluma password reset code",
            Body = $"Hello {name},\n\nYour Pluma password reset code is {code}.\nIt expires in 10 minutes and can be used once.\n\nIf you did not ask to reset your password, you can ignore this message."
        };
        using var client = new SmtpClient(smtpHost, smtpPort)
        {
            EnableSsl = smtpSsl,
            DeliveryMethod = SmtpDeliveryMethod.Network,
            UseDefaultCredentials = false
        };
        if (!string.IsNullOrWhiteSpace(smtpUser))
            client.Credentials = new NetworkCredential(smtpUser, smtpPass);
        await client.SendMailAsync(message, ct);
        return true;
    }
    catch (Exception ex)
    {
        app.Logger.LogError(ex, "Could not send a password reset email.");
        return false;
    }
}

async Task SendVerificationEmailAsync(string email, string name, string code, bool emailChange, CancellationToken ct, string? schoolSlug = null)
{
    if (!smtpConfigured) throw new InvalidOperationException("SMTP is not configured.");
    var purpose = emailChange ? "verify your new email address" : "verify your Pluma account";
    var body = $"Hello {name},\n\nYour Pluma verification code is: {code}\n\nUse this 6-digit code to {purpose}. It expires in 10 minutes and can be used once.\n\nIf you did not request this, you can ignore this message.";

    using var message = new MailMessage(smtpFrom, email)
    {
        Subject = emailChange ? "Your Pluma email verification code" : "Your Pluma verification code",
        Body = body
    };
    using var client = new SmtpClient(smtpHost, smtpPort)
    {
        EnableSsl = smtpSsl,
        DeliveryMethod = SmtpDeliveryMethod.Network,
        UseDefaultCredentials = false
    };
    if (!string.IsNullOrWhiteSpace(smtpUser))
        client.Credentials = new NetworkCredential(smtpUser, smtpPass);
    await client.SendMailAsync(message, ct);
}

auth.MapPost("/bootstrap-school", async (BootstrapSchoolRequest? input, HttpRequest http, NpgsqlDataSource db, IConfiguration config, CancellationToken ct) =>
{
    var expected = config["Bootstrap:Key"];
    var supplied = http.Headers["X-Pluma-Bootstrap"].ToString();
    if (string.IsNullOrWhiteSpace(expected) || !FixedEquals(expected, supplied)) return Results.Unauthorized();
    if (input is null || !ValidName(input.SchoolName, 160) || !ValidName(input.AdminName, 120) || !ValidEmail(input.AdminEmail) || !StrongPassword(input.AdminPassword) || !ValidSlug(input.Slug))
        return Error(400, "Invalid bootstrap request.");

    var schoolId = Guid.NewGuid(); var userId = Guid.NewGuid(); var now = DateTimeOffset.UtcNow;
    await using var connection = await db.OpenConnectionAsync(ct);
    await using var tx = await connection.BeginTransactionAsync(ct);
    try
    {
        await using (var school = new NpgsqlCommand("INSERT INTO schools(id,name,slug,status) VALUES(@id,@name,@slug,'active')", connection, tx))
        {
            school.Parameters.AddWithValue("id", schoolId); school.Parameters.AddWithValue("name", input.SchoolName.Trim()); school.Parameters.AddWithValue("slug", input.Slug.Trim().ToLowerInvariant());
            await school.ExecuteNonQueryAsync(ct);
        }
        await InsertUserAsync(connection, tx, userId, input.AdminName.Trim(), input.AdminEmail, BCrypt.Net.BCrypt.HashPassword(input.AdminPassword, 12), ct);
        await using (var membership = new NpgsqlCommand("INSERT INTO school_memberships(school_id,user_id,role,status) VALUES(@school,@user,'school_admin','active')", connection, tx))
        {
            membership.Parameters.AddWithValue("school", schoolId); membership.Parameters.AddWithValue("user", userId); await membership.ExecuteNonQueryAsync(ct);
        }
        await tx.CommitAsync(ct);
        var (sessionId, refreshToken) = await IssueSessionAsync(plumaDb, userId, schoolId, "school_admin", ct);
        return Results.Ok(MakeToken(userId, input.AdminName.Trim(), schoolId, "school_admin", sessionId, jwtIssuer, jwtAudience, signingKey, lifetimeMinutes, now, refreshToken));
    }
    catch (PostgresException ex) when (ex.SqlState == "23505")
    {
        await tx.RollbackAsync(ct); return Results.Conflict(new { error = "School slug or account email already exists." });
    }
}).RequireRateLimiting("auth");

auth.MapPost("/register", async (RegisterRequest? input, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (input is null || !ValidName(input.Name, 120) || !ValidEmail(input.Email) ||
        string.IsNullOrEmpty(input.Password) || !StrongPassword(input.Password) || !ValidSlug(input.SchoolSlug) ||
        !registrationRoles.Contains(input.Role))
        return Error(400, allowOpenRoleRegistration
            ? "Provide a valid name, email, password, school and account type."
            : "Provide a valid name, email, password, school address and student or parent account type.");

    await using var connection = await db.OpenConnectionAsync(ct);
    await using var tx = await connection.BeginTransactionAsync(ct);
    Guid schoolId;
    bool studentRegistrationEnabled;
    await using (var school = new NpgsqlCommand(
        "SELECT id,allow_student_registration FROM schools WHERE slug=@slug AND status='active'",
        connection, tx))
    {
        school.Parameters.AddWithValue("slug", input.SchoolSlug.Trim().ToLowerInvariant());
        await using var reader = await school.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            await tx.RollbackAsync(ct);
            return Error(400, "School address is invalid or not accepting accounts.");
        }
        schoolId = reader.GetGuid(0);
        studentRegistrationEnabled = reader.GetBoolean(1);
    }

    if (input.Role == "student" && !studentRegistrationEnabled)
    {
        await tx.RollbackAsync(ct);
        return Error(403, "Student self-registration is disabled for this school.");
    }

    var normalizedEmail = NormalizeEmail(input.Email);
    Guid? existingUserId = null;
    string name = input.Name.Trim();
    string passwordHash = BCrypt.Net.BCrypt.HashPassword(input.Password, 12);
    var existingUserVerified = false;
    await using (var find = new NpgsqlCommand(
        "SELECT id,name,password_hash,email_verified_at FROM users WHERE normalized_email=@email FOR UPDATE",
        connection, tx))
    {
        find.Parameters.AddWithValue("email", normalizedEmail);
        await using var reader = await find.ExecuteReaderAsync(ct);
        if (await reader.ReadAsync(ct))
        {
            existingUserId = reader.GetGuid(0);
            name = reader.GetString(1);
            var existingHash = reader.GetString(2);
            passwordHash = existingHash;
            existingUserVerified = !reader.IsDBNull(3);
            await reader.DisposeAsync();
            if (!BCrypt.Net.BCrypt.Verify(input.Password, existingHash))
            {
                await tx.RollbackAsync(ct);
                return Error(409, "Could not register using these details.");
            }
        }
    }

    if (existingUserId is not null && existingUserVerified)
    {
        var userId = existingUserId.Value;
        await using (var membership = new NpgsqlCommand(
            "INSERT INTO school_memberships(school_id,user_id,role,status) VALUES(@school,@user,@role,'active') ON CONFLICT DO NOTHING",
            connection, tx))
        {
            membership.Parameters.AddWithValue("school", schoolId);
            membership.Parameters.AddWithValue("user", userId);
            membership.Parameters.AddWithValue("role", input.Role);
            await membership.ExecuteNonQueryAsync(ct);
        }

        var sessionId = Guid.NewGuid();
        var refreshToken = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var refreshHash = SHA256.HashData(Encoding.UTF8.GetBytes(refreshToken));
        await using (var session = new NpgsqlCommand("""
            INSERT INTO auth_sessions(id,user_id,school_id,role,refresh_hash,expires_at)
            VALUES(@id,@user,@school,@role,@hash,now()+interval '14 days')
            """, connection, tx))
        {
            session.Parameters.AddWithValue("id", sessionId);
            session.Parameters.AddWithValue("user", userId);
            session.Parameters.AddWithValue("school", schoolId);
            session.Parameters.AddWithValue("role", input.Role);
            session.Parameters.AddWithValue("hash", refreshHash);
            await session.ExecuteNonQueryAsync(ct);
        }

        await tx.CommitAsync(ct);
        return Results.Ok(MakeToken(userId, name, schoolId, input.Role, sessionId,
            jwtIssuer, jwtAudience, signingKey, lifetimeMinutes, DateTimeOffset.UtcNow, refreshToken));
    }

    if (!smtpConfigured)
    {
        await tx.RollbackAsync(ct);
        return Error(503, "Email verification is unavailable. Configure SMTP and try again.");
    }

    var verificationCode = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
    var codeHash = HashOtp(verificationCode, jwtSecret, "registration-verification");
    await using (var pending = new NpgsqlCommand("""
        INSERT INTO pending_registrations(
            id,school_id,name,email,normalized_email,password_hash,role,code_hash,attempts,expires_at)
        VALUES(@id,@school,@name,@email,@normalized,@password,@role,@hash,0,now()+interval '10 minutes')
        ON CONFLICT(normalized_email) DO UPDATE SET
            school_id=EXCLUDED.school_id,name=EXCLUDED.name,email=EXCLUDED.email,
            password_hash=EXCLUDED.password_hash,role=EXCLUDED.role,code_hash=EXCLUDED.code_hash,
            attempts=0,expires_at=EXCLUDED.expires_at,created_at=now()
        """, connection, tx))
    {
        pending.Parameters.AddWithValue("id", Guid.NewGuid());
        pending.Parameters.AddWithValue("school", schoolId);
        pending.Parameters.AddWithValue("name", name);
        pending.Parameters.AddWithValue("email", input.Email.Trim());
        pending.Parameters.AddWithValue("normalized", normalizedEmail);
        pending.Parameters.AddWithValue("password", passwordHash);
        pending.Parameters.AddWithValue("role", input.Role);
        pending.Parameters.AddWithValue("hash", codeHash);
        await pending.ExecuteNonQueryAsync(ct);
    }
    await tx.CommitAsync(ct);

    if (smtpConfigured)
    {
        try
        {
            await SendVerificationEmailAsync(input.Email.Trim(), name, verificationCode, false, ct, input.SchoolSlug.Trim().ToLowerInvariant());
        }
        catch (SmtpException ex)
        {
            app.Logger.LogError(ex, "Could not send an account verification email.");
            return Error(503, "Email verification could not be sent. Please try again later.");
        }
    }

    return Results.Ok(new
    {
        verificationRequired = true,
        email = input.Email.Trim(),
        message = "We sent a 6-digit code to your email."
    });
}).RequireRateLimiting("auth");

auth.MapPost("/register/verify", async (VerifyRegistrationRequest? input, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (input is null || !ValidEmail(input.Email) || !ValidSlug(input.SchoolSlug) ||
        !Regex.IsMatch(input.Code?.Trim() ?? "", @"^\d{6}$"))
        return Error(400, "Enter a valid email, school address and 6-digit verification code.");

    var normalizedEmail = NormalizeEmail(input.Email);
    var schoolSlug = input.SchoolSlug.Trim().ToLowerInvariant();
    var suppliedHash = HashOtp(input.Code!.Trim(), jwtSecret, "registration-verification");
    await using var connection = await db.OpenConnectionAsync(ct);
    await using var tx = await connection.BeginTransactionAsync(ct);
    Guid pendingId; Guid schoolId; string name; string email; string passwordHash; string role; byte[] storedHash; int attempts;
    await using (var find = new NpgsqlCommand("""
        SELECT p.id,p.school_id,p.name,p.email,p.password_hash,p.role,p.code_hash,p.attempts
        FROM pending_registrations p
        JOIN schools s ON s.id=p.school_id AND s.status='active'
        WHERE p.normalized_email=@email AND s.slug=@slug
          AND p.expires_at>now() AND p.attempts<@max
        FOR UPDATE OF p
        """, connection, tx))
    {
        find.Parameters.AddWithValue("email", normalizedEmail);
        find.Parameters.AddWithValue("slug", schoolSlug);
        find.Parameters.AddWithValue("max", maxOtpAttempts);
        await using var reader = await find.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            await reader.DisposeAsync();
            await tx.RollbackAsync(ct);
            return Error(400, "That code is invalid or expired. Request a new code.");
        }
        pendingId = reader.GetGuid(0); schoolId = reader.GetGuid(1); name = reader.GetString(2);
        email = reader.GetString(3); passwordHash = reader.GetString(4); role = reader.GetString(5);
        storedHash = reader.GetFieldValue<byte[]>(6); attempts = reader.GetInt32(7);
    }

    if (!CryptographicOperations.FixedTimeEquals(suppliedHash, storedHash))
    {
        var nextAttempts = attempts + 1;
        await using var fail = new NpgsqlCommand("""
            UPDATE pending_registrations SET attempts=@attempts,
                expires_at=CASE WHEN @attempts>=@max THEN now() ELSE expires_at END
            WHERE id=@id
            """, connection, tx);
        fail.Parameters.AddWithValue("attempts", nextAttempts);
        fail.Parameters.AddWithValue("max", maxOtpAttempts);
        fail.Parameters.AddWithValue("id", pendingId);
        await fail.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct);
        return Error(400, nextAttempts >= maxOtpAttempts
            ? "Too many incorrect codes. Request a new code."
            : "That code is incorrect. Check the 6-digit code and try again.");
    }

    Guid userId;
    await using (var findUser = new NpgsqlCommand(
        "SELECT id,name FROM users WHERE normalized_email=@email FOR UPDATE", connection, tx))
    {
        findUser.Parameters.AddWithValue("email", normalizedEmail);
        await using var reader = await findUser.ExecuteReaderAsync(ct);
        if (await reader.ReadAsync(ct))
        {
            userId = reader.GetGuid(0);
            name = reader.GetString(1);
            await reader.DisposeAsync();
            await using var verify = new NpgsqlCommand(
                "UPDATE users SET email_verified_at=COALESCE(email_verified_at,now()),updated_at=now() WHERE id=@id",
                connection, tx);
            verify.Parameters.AddWithValue("id", userId);
            await verify.ExecuteNonQueryAsync(ct);
        }
        else
        {
            await reader.DisposeAsync();
            userId = Guid.NewGuid();
            await InsertUserAsync(connection, tx, userId, name, email, passwordHash, ct);
        }
    }

    await using (var membership = new NpgsqlCommand("""
        INSERT INTO school_memberships(school_id,user_id,role,status)
        VALUES(@school,@user,@role,'active')
        """, connection, tx))
    {
        membership.Parameters.AddWithValue("school", schoolId);
        membership.Parameters.AddWithValue("user", userId);
        membership.Parameters.AddWithValue("role", role);
        await membership.ExecuteNonQueryAsync(ct);
    }
    await using (var consume = new NpgsqlCommand("DELETE FROM pending_registrations WHERE id=@id", connection, tx))
    {
        consume.Parameters.AddWithValue("id", pendingId);
        await consume.ExecuteNonQueryAsync(ct);
    }

    var sessionId = Guid.NewGuid();
    var refreshToken = CreateRefreshToken();
    await InsertSessionAsync(connection, tx, sessionId, userId, schoolId, role, refreshToken, ct);
    await tx.CommitAsync(ct);
    return Results.Ok(MakeToken(userId, name, schoolId, role, sessionId,
        jwtIssuer, jwtAudience, signingKey, lifetimeMinutes, DateTimeOffset.UtcNow, refreshToken));
}).RequireRateLimiting("auth");

auth.MapPost("/register/resend", async (ResendRegistrationVerificationRequest? input, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (input is null || !ValidEmail(input.Email) || !ValidSlug(input.SchoolSlug))
        return Error(400, "Enter a valid email address.");
    if (!smtpConfigured)
        return Error(503, "Email verification is unavailable. Configure SMTP and try again.");

    var normalizedEmail = NormalizeEmail(input.Email);
    var schoolSlug = input.SchoolSlug.Trim().ToLowerInvariant();
    var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
    string name; string email;
    await using (var command = db.CreateCommand("""
        UPDATE pending_registrations p
        SET code_hash=@hash,attempts=0,expires_at=now()+interval '10 minutes',created_at=now()
        FROM schools s
        WHERE p.school_id=s.id AND s.slug=@slug AND s.status='active'
          AND p.normalized_email=@email
          AND p.created_at <= now() - interval '60 seconds'
        RETURNING p.name,p.email
        """))
    {
        command.Parameters.AddWithValue("hash", HashOtp(code, jwtSecret, "registration-verification"));
        command.Parameters.AddWithValue("slug", schoolSlug);
        command.Parameters.AddWithValue("email", normalizedEmail);
        await using var reader = await command.ExecuteReaderAsync(ct);
        if (await reader.ReadAsync(ct))
        {
            name = reader.GetString(0); email = reader.GetString(1);
        }
        else
        {
            await reader.DisposeAsync();
            await using var exists = db.CreateCommand("""
                SELECT 1 FROM pending_registrations p
                JOIN schools s ON s.id=p.school_id AND s.slug=@slug AND s.status='active'
                WHERE p.normalized_email=@email
                """);
            exists.Parameters.AddWithValue("slug", schoolSlug);
            exists.Parameters.AddWithValue("email", normalizedEmail);
            if (await exists.ExecuteScalarAsync(ct) is not null)
                return Error(429, "Please wait 60 seconds before requesting a new code.");
            return Results.Ok(new { message = "If a pending account matches that email, a new code has been sent." });
        }
    }

    if (smtpConfigured)
    {
        try
        {
            await SendVerificationEmailAsync(email, name, code, false, ct, schoolSlug);
        }
        catch (SmtpException ex)
        {
            app.Logger.LogError(ex, "Could not resend an account verification email.");
            return Error(503, "Email verification could not be sent. Please try again later.");
        }
    }

    return Results.Ok(new
    {
        message = "We sent a 6-digit code to your email."
    });
}).RequireRateLimiting("auth");

auth.MapPost("/login", (LoginRequest? input, NpgsqlDataSource db, CancellationToken ct) =>
    LoginAsync(input, db, false, ct)).RequireRateLimiting("auth");

auth.MapPost("/admin/login", (LoginRequest? input, NpgsqlDataSource db, CancellationToken ct) =>
    LoginAsync(input, db, true, ct)).RequireRateLimiting("auth");

auth.MapPost("/password/forgot", async (ForgotPasswordRequest? input, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (input is null || !ValidEmail(input.Email) || !ValidSlug(input.SchoolSlug))
        return Error(400, "Enter a valid email address.");

    const string genericMessage = "If an account matches that email, we sent a 6-digit code. It expires in 10 minutes.";
    var emailKey = NormalizeEmail(input.Email);
    var slugKey = input.SchoolSlug.Trim().ToLowerInvariant();

    Guid userId; string name;
    await using (var find = db.CreateCommand("""
        SELECT u.id,u.name FROM users u
        JOIN school_memberships m ON m.user_id=u.id AND m.status='active'
        JOIN schools s ON s.id=m.school_id AND s.status='active'
        WHERE u.normalized_email=@email AND u.is_active AND s.slug=@slug
        ORDER BY m.created_at LIMIT 1
        """))
    {
        find.Parameters.AddWithValue("email", emailKey); find.Parameters.AddWithValue("slug", slugKey);
        await using var reader = await find.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
            return Results.Ok(new { message = genericMessage });
        userId = reader.GetGuid(0); name = reader.GetString(1);
    }

    var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
    var codeHash = HashOtp(code, jwtSecret, "password-reset");
    await using var connection = await db.OpenConnectionAsync(ct);
    await using var tx = await connection.BeginTransactionAsync(ct);
    await using (var invalidate = new NpgsqlCommand(
        "UPDATE password_reset_codes SET consumed_at=now() WHERE user_id=@user AND consumed_at IS NULL", connection, tx))
    {
        invalidate.Parameters.AddWithValue("user", userId);
        await invalidate.ExecuteNonQueryAsync(ct);
    }
    await using (var insert = new NpgsqlCommand("""
        INSERT INTO password_reset_codes(id,user_id,code_hash,expires_at)
        VALUES(@id,@user,@hash,now()+interval '10 minutes')
        """, connection, tx))
    {
        insert.Parameters.AddWithValue("id", Guid.NewGuid());
        insert.Parameters.AddWithValue("user", userId);
        insert.Parameters.AddWithValue("hash", codeHash);
        await insert.ExecuteNonQueryAsync(ct);
    }
    await tx.CommitAsync(ct);

    var sent = await TrySendPasswordResetAsync(emailKey, name, code, ct);
    if (!sent)
    {
        if (exposePasswordResetOtp)
            app.Logger.LogInformation("Password reset code for {Email}: {Code}", emailKey, code);
        else
            app.Logger.LogError("Password reset requested for {Email}, but Smtp is not configured.", emailKey);
    }

    return Results.Ok(new { message = genericMessage });
}).RequireRateLimiting("auth");

auth.MapPost("/password/reset", async (ResetPasswordRequest? input, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (input is null || !ValidEmail(input.Email) || !ValidSlug(input.SchoolSlug) ||
        !Regex.IsMatch(input.Code?.Trim() ?? "", @"^\d{6}$") || !StrongPassword(input.NewPassword))
        return Error(400, "Enter your email, the 6-digit code and a new password of at least 10 characters with upper-case, lower-case and a number.");

    const string invalidMessage = "That code is invalid or has expired. Request a new code.";
    var emailKey = NormalizeEmail(input.Email);
    var slugKey = input.SchoolSlug.Trim().ToLowerInvariant();
    var code = input.Code!.Trim();
    await using var connection = await db.OpenConnectionAsync(ct);
    await using var tx = await connection.BeginTransactionAsync(ct);

    Guid resetId; Guid userId; byte[] storedHash; int attempts;
    await using (var find = new NpgsqlCommand("""
        SELECT r.id,r.user_id,r.code_hash,r.attempts
        FROM password_reset_codes r
        JOIN users u ON u.id=r.user_id AND u.is_active
        JOIN school_memberships m ON m.user_id=u.id AND m.status='active'
        JOIN schools s ON s.id=m.school_id AND s.status='active'
        WHERE u.normalized_email=@email AND s.slug=@slug
          AND r.consumed_at IS NULL AND r.expires_at>now() AND r.attempts<@max
        ORDER BY r.created_at DESC LIMIT 1 FOR UPDATE OF r
        """, connection, tx))
    {
        find.Parameters.AddWithValue("email", emailKey);
        find.Parameters.AddWithValue("slug", slugKey);
        find.Parameters.AddWithValue("max", maxOtpAttempts);
        await using var reader = await find.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            await reader.DisposeAsync();
            await tx.RollbackAsync(ct);
            return Error(400, invalidMessage);
        }
        resetId = reader.GetGuid(0); userId = reader.GetGuid(1);
        storedHash = reader.GetFieldValue<byte[]>(2); attempts = reader.GetInt32(3);
    }

    var suppliedHash = HashOtp(code, jwtSecret, "password-reset");
    if (suppliedHash.Length != storedHash.Length || !CryptographicOperations.FixedTimeEquals(suppliedHash, storedHash))
    {
        var nextAttempts = attempts + 1;
        await using (var fail = new NpgsqlCommand("""
            UPDATE password_reset_codes
            SET attempts=@attempts,
                consumed_at=CASE WHEN @attempts>=@max THEN now() ELSE consumed_at END
            WHERE id=@id
            """, connection, tx))
        {
            fail.Parameters.AddWithValue("attempts", nextAttempts);
            fail.Parameters.AddWithValue("max", maxOtpAttempts);
            fail.Parameters.AddWithValue("id", resetId);
            await fail.ExecuteNonQueryAsync(ct);
        }
        await tx.CommitAsync(ct);
        return Error(400, nextAttempts >= maxOtpAttempts
            ? "Too many incorrect codes. Request a new code."
            : "That code is incorrect. Check the 6-digit code and try again.");
    }

    await using (var update = new NpgsqlCommand(
        "UPDATE users SET password_hash=@hash, updated_at=now() WHERE id=@user", connection, tx))
    {
        update.Parameters.AddWithValue("hash", BCrypt.Net.BCrypt.HashPassword(input.NewPassword, 12));
        update.Parameters.AddWithValue("user", userId);
        await update.ExecuteNonQueryAsync(ct);
    }
    await using (var consume = new NpgsqlCommand(
        "UPDATE password_reset_codes SET consumed_at=now() WHERE user_id=@user AND consumed_at IS NULL", connection, tx))
    {
        consume.Parameters.AddWithValue("user", userId);
        await consume.ExecuteNonQueryAsync(ct);
    }
    await using (var revoke = new NpgsqlCommand(
        "UPDATE auth_sessions SET revoked_at=now(), updated_at=now() WHERE user_id=@user AND revoked_at IS NULL", connection, tx))
    {
        revoke.Parameters.AddWithValue("user", userId);
        await revoke.ExecuteNonQueryAsync(ct);
    }
    await tx.CommitAsync(ct);

    loginFailures.TryRemove(slugKey + "|" + emailKey, out _);
    return Results.Ok(new { message = "Password updated. Sign in with your new password." });
}).RequireRateLimiting("auth");

auth.MapPost("/refresh", async (RefreshSessionRequest? input, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (input is null || string.IsNullOrWhiteSpace(input.RefreshToken))
        return Results.Unauthorized();

    var refreshHash = SHA256.HashData(Encoding.UTF8.GetBytes(input.RefreshToken));
    await using var connection = await db.OpenConnectionAsync(ct);
    await using var tx = await connection.BeginTransactionAsync(ct);
    await using var find = new NpgsqlCommand("""
        SELECT s.id,s.user_id,s.school_id,s.role,u.name
        FROM auth_sessions s
        JOIN users u ON u.id=s.user_id
        JOIN schools sc ON sc.id=s.school_id
        JOIN school_memberships m ON m.school_id=s.school_id AND m.user_id=s.user_id
        WHERE s.refresh_hash=@hash AND s.revoked_at IS NULL AND s.expires_at>now()
          AND u.is_active AND sc.status='active' AND m.status='active' AND m.role=s.role
        FOR UPDATE
        """, connection, tx);
    find.Parameters.AddWithValue("hash", refreshHash);
    await using var reader = await find.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct))
    {
        await tx.RollbackAsync(ct);
        return Results.Unauthorized();
    }

    var sessionId = reader.GetGuid(0);
    var userId = reader.GetGuid(1);
    var schoolId = reader.GetGuid(2);
    var role = reader.GetString(3);
    var name = reader.GetString(4);
    await reader.DisposeAsync();

    var newRefreshToken = Convert.ToBase64String(RandomNumberGenerator.GetBytes(48))
        .TrimEnd('=').Replace('+', '-').Replace('/', '_');
    var newRefreshHash = SHA256.HashData(Encoding.UTF8.GetBytes(newRefreshToken));
    await using var rotate = new NpgsqlCommand("""
        UPDATE auth_sessions
        SET refresh_hash=@hash, expires_at=now()+interval '14 days', updated_at=now()
        WHERE id=@id
        """, connection, tx);
    rotate.Parameters.AddWithValue("hash", newRefreshHash);
    rotate.Parameters.AddWithValue("id", sessionId);
    await rotate.ExecuteNonQueryAsync(ct);
    await tx.CommitAsync(ct);

    return Results.Ok(MakeToken(userId, name, schoolId, role, sessionId, jwtIssuer, jwtAudience, signingKey, lifetimeMinutes, DateTimeOffset.UtcNow, newRefreshToken));
}).RequireRateLimiting("auth");

auth.MapPost("/logout", async (ClaimsPrincipal principal, NpgsqlDataSource db, CancellationToken ct) =>
{
    var sidValue = principal.FindFirstValue("sid");
    if (!Guid.TryParse(sidValue, out var sessionId))
        return Results.Unauthorized();
    await using var command = db.CreateCommand("UPDATE auth_sessions SET revoked_at=now(),updated_at=now() WHERE id=@id");
    command.Parameters.AddWithValue("id", sessionId);
    await command.ExecuteNonQueryAsync(ct);
    return Results.NoContent();
}).RequireAuthorization();

app.MapGet("/api/v1/me", async (ClaimsPrincipal principal, NpgsqlDataSource db, CancellationToken ct) =>
{
    await using var command = db.CreateCommand("""
        SELECT name,email,email_verified_at
        FROM users
        WHERE id=@id AND is_active
        """);
    command.Parameters.AddWithValue("id", UserId(principal));
    await using var reader = await command.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct)) return Results.Unauthorized();
    return Results.Ok(new
    {
        id = UserId(principal),
        schoolId = SchoolId(principal),
        name = reader.GetString(0),
        email = reader.GetString(1),
        emailVerified = !reader.IsDBNull(2),
        role = Role(principal)
    });
}).RequireAuthorization();

app.MapPatch("/api/v1/me", async (ProfileUpdateRequest? input, ClaimsPrincipal principal, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (input is null || !ValidName(input.Name, 120))
        return Error(400, "Enter a display name between 1 and 120 characters.");
    await using var command = db.CreateCommand("""
        UPDATE users SET name=@name,updated_at=now()
        WHERE id=@id AND is_active
        RETURNING name,email,email_verified_at
        """);
    command.Parameters.AddWithValue("name", input.Name.Trim());
    command.Parameters.AddWithValue("id", UserId(principal));
    await using var reader = await command.ExecuteReaderAsync(ct);
    if (!await reader.ReadAsync(ct)) return Results.Unauthorized();
    return Results.Ok(new
    {
        name = reader.GetString(0),
        email = reader.GetString(1),
        emailVerified = !reader.IsDBNull(2)
    });
}).RequireAuthorization();

app.MapPost("/api/v1/me/email-change", async (EmailChangeRequest? input, ClaimsPrincipal principal, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (input is null || !ValidEmail(input.NewEmail))
        return Error(400, "Enter a valid email address.");
    if (!smtpConfigured)
        return Error(503, "Email verification is unavailable. Configure SMTP and try again.");

    var userId = UserId(principal);
    var email = input.NewEmail.Trim();
    var normalizedEmail = NormalizeEmail(email);
    string name; string currentEmail;
    await using (var profile = db.CreateCommand("SELECT name,email FROM users WHERE id=@id AND is_active"))
    {
        profile.Parameters.AddWithValue("id", userId);
        await using var reader = await profile.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return Results.Unauthorized();
        name = reader.GetString(0);
        currentEmail = reader.GetString(1);
    }
    if (NormalizeEmail(currentEmail) == normalizedEmail)
        return Error(400, "That is already the email address on your account.");

    var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
    await using var connection = await db.OpenConnectionAsync(ct);
    await using var tx = await connection.BeginTransactionAsync(ct);
    await using (var conflict = new NpgsqlCommand("""
        SELECT EXISTS(SELECT 1 FROM users WHERE normalized_email=@email AND id<>@user)
            OR EXISTS(SELECT 1 FROM pending_email_changes
                      WHERE normalized_email=@email AND user_id<>@user AND consumed_at IS NULL)
        """, connection, tx))
    {
        conflict.Parameters.AddWithValue("email", normalizedEmail);
        conflict.Parameters.AddWithValue("user", userId);
        if ((bool)(await conflict.ExecuteScalarAsync(ct) ?? true))
        {
            await tx.RollbackAsync(ct);
            return Error(409, "That email address cannot be used.");
        }
    }
    await using (var consume = new NpgsqlCommand(
        "UPDATE pending_email_changes SET consumed_at=now() WHERE user_id=@user AND consumed_at IS NULL",
        connection, tx))
    {
        consume.Parameters.AddWithValue("user", userId);
        await consume.ExecuteNonQueryAsync(ct);
    }
    var codeHash = HashOtp(code, jwtSecret, "email-change-verification");
    await using (var insert = new NpgsqlCommand("""
        INSERT INTO pending_email_changes(id,user_id,email,normalized_email,code_hash,attempts,expires_at)
        VALUES(@id,@user,@email,@normalized,@hash,0,now()+interval '10 minutes')
        """, connection, tx))
    {
        insert.Parameters.AddWithValue("id", Guid.NewGuid());
        insert.Parameters.AddWithValue("user", userId);
        insert.Parameters.AddWithValue("email", email);
        insert.Parameters.AddWithValue("normalized", normalizedEmail);
        insert.Parameters.AddWithValue("hash", codeHash);
        try
        {
            await insert.ExecuteNonQueryAsync(ct);
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            await tx.RollbackAsync(ct);
            return Error(409, "That email address cannot be used.");
        }
    }
    await tx.CommitAsync(ct);

    if (smtpConfigured)
    {
        try
        {
            await SendVerificationEmailAsync(email, name, code, true, ct);
        }
        catch (SmtpException ex)
        {
            app.Logger.LogError(ex, "Could not send an email-change verification message.");
            return Error(503, "Email verification could not be sent. Please try again later.");
        }
    }

    return Results.Ok(new
    {
        verificationRequired = true,
        message = "A verification code was sent to the new address. Your current email stays active until verification."
    });
}).RequireAuthorization().RequireRateLimiting("auth");

app.MapPost("/api/v1/me/email-change/verify", async (VerifyEmailChangeRequest? input, ClaimsPrincipal principal, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (input is null || !Regex.IsMatch(input.Code?.Trim() ?? "", @"^\d{6}$"))
        return Error(400, "Enter the 6-digit verification code.");

    var userId = UserId(principal);
    var sessionId = SessionId(principal);
    var suppliedHash = HashOtp(input.Code!.Trim(), jwtSecret, "email-change-verification");
    await using var connection = await db.OpenConnectionAsync(ct);
    await using var tx = await connection.BeginTransactionAsync(ct);
    Guid requestId; string email; string normalizedEmail; byte[] storedHash; int attempts;
    await using (var find = new NpgsqlCommand("""
        SELECT id,email,normalized_email,code_hash,attempts
        FROM pending_email_changes
        WHERE user_id=@user AND consumed_at IS NULL AND expires_at>now() AND attempts<@max
        ORDER BY created_at DESC LIMIT 1 FOR UPDATE
        """, connection, tx))
    {
        find.Parameters.AddWithValue("user", userId);
        find.Parameters.AddWithValue("max", maxOtpAttempts);
        await using var reader = await find.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct))
        {
            await reader.DisposeAsync();
            await tx.RollbackAsync(ct);
            return Error(400, "That code is invalid or expired. Request a new code.");
        }
        requestId = reader.GetGuid(0); email = reader.GetString(1);
        normalizedEmail = reader.GetString(2); storedHash = reader.GetFieldValue<byte[]>(3);
        attempts = reader.GetInt32(4);
    }

    if (!CryptographicOperations.FixedTimeEquals(suppliedHash, storedHash))
    {
        var nextAttempts = attempts + 1;
        await using var fail = new NpgsqlCommand("""
            UPDATE pending_email_changes SET attempts=@attempts,
                consumed_at=CASE WHEN @attempts>=@max THEN now() ELSE consumed_at END
            WHERE id=@id
            """, connection, tx);
        fail.Parameters.AddWithValue("attempts", nextAttempts);
        fail.Parameters.AddWithValue("max", maxOtpAttempts);
        fail.Parameters.AddWithValue("id", requestId);
        await fail.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct);
        return Error(400, nextAttempts >= maxOtpAttempts
            ? "Too many incorrect codes. Request a new code."
            : "That code is incorrect. Check the 6-digit code and try again.");
    }

    await using (var update = new NpgsqlCommand("""
        UPDATE users SET email=@email,normalized_email=@normalized,email_verified_at=now(),updated_at=now()
        WHERE id=@user AND is_active
        """, connection, tx))
    {
        update.Parameters.AddWithValue("email", email);
        update.Parameters.AddWithValue("normalized", normalizedEmail);
        update.Parameters.AddWithValue("user", userId);
        try
        {
            if (await update.ExecuteNonQueryAsync(ct) == 0)
            {
                await tx.RollbackAsync(ct);
                return Results.Unauthorized();
            }
        }
        catch (PostgresException ex) when (ex.SqlState == "23505")
        {
            await tx.RollbackAsync(ct);
            return Error(409, "That email address cannot be used.");
        }
    }
    await using (var consume = new NpgsqlCommand(
        "UPDATE pending_email_changes SET consumed_at=now() WHERE user_id=@user AND consumed_at IS NULL",
        connection, tx))
    {
        consume.Parameters.AddWithValue("user", userId);
        await consume.ExecuteNonQueryAsync(ct);
    }
    await using (var revoke = new NpgsqlCommand("""
        UPDATE auth_sessions SET revoked_at=now(),updated_at=now()
        WHERE user_id=@user AND id<>@session AND revoked_at IS NULL
        """, connection, tx))
    {
        revoke.Parameters.AddWithValue("user", userId);
        revoke.Parameters.AddWithValue("session", sessionId);
        await revoke.ExecuteNonQueryAsync(ct);
    }
    await tx.CommitAsync(ct);
    return Results.Ok(new { email, emailVerified = true, message = "Your email address has been updated." });
}).RequireAuthorization().RequireRateLimiting("auth");

app.MapPost("/api/v1/me/password", async (PasswordChangeRequest? input, ClaimsPrincipal principal, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (input is null || string.IsNullOrEmpty(input.CurrentPassword) ||
        string.IsNullOrEmpty(input.NewPassword) || !StrongPassword(input.NewPassword))
        return Error(400, "Enter your current password and a new password of at least 10 characters with upper-case, lower-case and a number.");

    var userId = UserId(principal);
    var sessionId = SessionId(principal);
    await using var connection = await db.OpenConnectionAsync(ct);
    await using var tx = await connection.BeginTransactionAsync(ct);
    string passwordHash;
    await using (var find = new NpgsqlCommand(
        "SELECT password_hash FROM users WHERE id=@user AND is_active FOR UPDATE", connection, tx))
    {
        find.Parameters.AddWithValue("user", userId);
        var stored = (string?)await find.ExecuteScalarAsync(ct);
        if (stored is null)
        {
            await tx.RollbackAsync(ct);
            return Results.Unauthorized();
        }
        passwordHash = stored;
    }
    if (!BCrypt.Net.BCrypt.Verify(input.CurrentPassword, passwordHash))
    {
        await tx.RollbackAsync(ct);
        return Error(400, "Your current password is incorrect.");
    }
    if (BCrypt.Net.BCrypt.Verify(input.NewPassword, passwordHash))
    {
        await tx.RollbackAsync(ct);
        return Error(400, "Choose a password different from your current one.");
    }

    await using (var update = new NpgsqlCommand(
        "UPDATE users SET password_hash=@hash,updated_at=now() WHERE id=@user", connection, tx))
    {
        update.Parameters.AddWithValue("hash", BCrypt.Net.BCrypt.HashPassword(input.NewPassword, 12));
        update.Parameters.AddWithValue("user", userId);
        await update.ExecuteNonQueryAsync(ct);
    }
    await using (var consume = new NpgsqlCommand(
        "UPDATE password_reset_codes SET consumed_at=now() WHERE user_id=@user AND consumed_at IS NULL",
        connection, tx))
    {
        consume.Parameters.AddWithValue("user", userId);
        await consume.ExecuteNonQueryAsync(ct);
    }
    await using (var revoke = new NpgsqlCommand("""
        UPDATE auth_sessions SET revoked_at=now(),updated_at=now()
        WHERE user_id=@user AND id<>@session AND revoked_at IS NULL
        """, connection, tx))
    {
        revoke.Parameters.AddWithValue("user", userId);
        revoke.Parameters.AddWithValue("session", sessionId);
        await revoke.ExecuteNonQueryAsync(ct);
    }
    await tx.CommitAsync(ct);
    return Results.Ok(new { message = "Password updated. Other signed-in devices were signed out." });
}).RequireAuthorization().RequireRateLimiting("auth");

async Task<JsonObject?> VerifyGoogleCredentialAsync(string credential, CancellationToken ct)
{
    if (string.IsNullOrWhiteSpace(googleClientId)) return null;
    using var http = new HttpClient();
    using var resp = await http.GetAsync($"https://oauth2.googleapis.com/tokeninfo?id_token={Uri.EscapeDataString(credential)}", ct);
    if (!resp.IsSuccessStatusCode) return null;
    var json = JsonNode.Parse(await resp.Content.ReadAsStringAsync(ct)) as JsonObject;
    if (json is null) return null;
    var aud = json["aud"]?.GetValue<string>();
    var iss = json["iss"]?.GetValue<string>();
    var email = json["email"]?.GetValue<string>();
    var emailVerified = json["email_verified"]?.GetValue<string>();
    var sub = json["sub"]?.GetValue<string>();
    var expStr = json["exp"]?.GetValue<string>();
    if (string.IsNullOrWhiteSpace(aud) || aud != googleClientId) return null;
    if (iss != "accounts.google.com" && iss != "https://accounts.google.com") return null;
    if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(sub)) return null;
    if (!string.Equals(emailVerified, "true", StringComparison.OrdinalIgnoreCase)) return null;
    if (long.TryParse(expStr, out var exp) && DateTimeOffset.FromUnixTimeSeconds(exp) < DateTimeOffset.UtcNow) return null;
    return json;
}

string MakeGoogleSignupToken(string email, string name, string sub)
{
    var creds = new SigningCredentials(signingKey, SecurityAlgorithms.HmacSha256);
    var token = new JwtSecurityToken(jwtIssuer, jwtAudience, new[]
    {
        new Claim("purpose", "google-signup"),
        new Claim("email", email),
        new Claim("name", name),
        new Claim("gsub", sub)
    }, DateTime.UtcNow, DateTime.UtcNow.AddMinutes(15), creds);
    return new JwtSecurityTokenHandler().WriteToken(token);
}

(bool Ok, string Email, string Name, string Sub) ReadGoogleSignupToken(string token)
{
    try
    {
        var handler = new JwtSecurityTokenHandler();
        var principal = handler.ValidateToken(token, new TokenValidationParameters
        {
            ValidateIssuer = true, ValidIssuer = jwtIssuer,
            ValidateAudience = true, ValidAudience = jwtAudience,
            ValidateIssuerSigningKey = true, IssuerSigningKey = signingKey,
            ValidateLifetime = true, ClockSkew = TimeSpan.FromSeconds(20)
        }, out _);
        if (principal.FindFirstValue("purpose") != "google-signup") return (false, "", "", "");
        var email = principal.FindFirstValue("email") ?? "";
        var name = principal.FindFirstValue("name") ?? "";
        var sub = principal.FindFirstValue("gsub") ?? "";
        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(sub)) return (false, "", "", "");
        return (true, email, name, sub);
    }
    catch { return (false, "", "", ""); }
}

async Task<IResult> CompleteGoogleSignInAsync(NpgsqlDataSource db, Guid schoolId, string email, string name, string sub, CancellationToken ct)
{
    var normalizedEmail = NormalizeEmail(email);
    await using var connection = await db.OpenConnectionAsync(ct);
    await using var tx = await connection.BeginTransactionAsync(ct);

    await using (var linked = new NpgsqlCommand("SELECT u.id, u.name, m.role FROM external_logins e JOIN users u ON u.id=e.user_id AND u.is_active JOIN school_memberships m ON m.user_id=u.id AND m.school_id=@school AND m.status='active' WHERE e.provider='google' AND e.provider_subject=@sub LIMIT 1", connection, tx))
    {
        linked.Parameters.AddWithValue("sub", sub);
        linked.Parameters.AddWithValue("school", schoolId);
        await using var reader = await linked.ExecuteReaderAsync(ct);
        if (await reader.ReadAsync(ct))
        {
            var userId = reader.GetGuid(0);
            var userName = reader.GetString(1);
            var role = reader.GetString(2);
            await reader.DisposeAsync();
            var (sessionId, refreshToken) = await IssueSessionAsync(plumaDb, userId, schoolId, role, ct);
            await tx.CommitAsync(ct);
            return Results.Ok(MakeToken(userId, userName, schoolId, role, sessionId, jwtIssuer, jwtAudience, signingKey, lifetimeMinutes, DateTimeOffset.UtcNow, refreshToken));
        }
    }

    await using (var existing = new NpgsqlCommand("SELECT u.id, u.name FROM users u WHERE u.normalized_email=@email AND u.is_active AND u.email_verified_at IS NOT NULL LIMIT 1", connection, tx))
    {
        existing.Parameters.AddWithValue("email", normalizedEmail);
        await using var reader = await existing.ExecuteReaderAsync(ct);
        if (await reader.ReadAsync(ct))
        {
            var userId = reader.GetGuid(0);
            var userName = reader.GetString(1);
            await reader.DisposeAsync();

            string? role = null;
            await using (var mem = new NpgsqlCommand("SELECT role FROM school_memberships WHERE user_id=@user AND school_id=@school AND status='active' LIMIT 1", connection, tx))
            {
                mem.Parameters.AddWithValue("user", userId);
                mem.Parameters.AddWithValue("school", schoolId);
                role = (string?)await mem.ExecuteScalarAsync(ct);
            }
            if (role is null)
            {
                await tx.RollbackAsync(ct);
                return Results.Ok(new { needsRole = true, email, name = userName, googleSignupToken = MakeGoogleSignupToken(email, userName, sub) });
            }

            await using (var linkCmd = new NpgsqlCommand("INSERT INTO external_logins(id,user_id,provider,provider_subject,email) VALUES(@id,@user,'google',@sub,@email) ON CONFLICT(provider,provider_subject) DO NOTHING", connection, tx))
            {
                linkCmd.Parameters.AddWithValue("id", Guid.NewGuid());
                linkCmd.Parameters.AddWithValue("user", userId);
                linkCmd.Parameters.AddWithValue("sub", sub);
                linkCmd.Parameters.AddWithValue("email", email);
                await linkCmd.ExecuteNonQueryAsync(ct);
            }
            await tx.CommitAsync(ct);
            var (sessionId, refreshToken) = await IssueSessionAsync(plumaDb, userId, schoolId, role, ct);
            return Results.Ok(MakeToken(userId, userName, schoolId, role, sessionId, jwtIssuer, jwtAudience, signingKey, lifetimeMinutes, DateTimeOffset.UtcNow, refreshToken));
        }
    }

    await tx.RollbackAsync(ct);
    return Results.Ok(new { needsRole = true, email, name, googleSignupToken = MakeGoogleSignupToken(email, name, sub) });
}

app.MapPost("/api/v1/auth/google", async (GoogleSignInRequest? input, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (input is null || string.IsNullOrWhiteSpace(input.Credential) || !ValidSlug(input.SchoolSlug))
        return Error(400, "Google sign-in could not be completed.");
    if (string.IsNullOrWhiteSpace(googleClientId))
        return Error(503, "Google sign-in is not configured.");

    var payload = await VerifyGoogleCredentialAsync(input.Credential, ct);
    if (payload is null) return Error(401, "Google sign-in could not be verified.");

    var email = (payload["email"]?.GetValue<string>() ?? "").Trim();
    var name = (payload["name"]?.GetValue<string>() ?? email.Split('@')[0]).Trim();
    var sub = payload["sub"]?.GetValue<string>() ?? "";
    if (!ValidEmail(email) || string.IsNullOrWhiteSpace(sub)) return Error(401, "Google sign-in could not be verified.");
    if (string.IsNullOrWhiteSpace(name)) name = email.Split('@')[0];
    if (name.Length > 120) name = name[..120];

    Guid schoolId;
    await using (var school = db.CreateCommand("SELECT id FROM schools WHERE slug=@slug AND status='active'"))
    {
        school.Parameters.AddWithValue("slug", input.SchoolSlug.Trim().ToLowerInvariant());
        var found = await school.ExecuteScalarAsync(ct);
        if (found is not Guid sid) return Error(400, "School address is invalid.");
        schoolId = sid;
    }

    return await CompleteGoogleSignInAsync(db, schoolId, email, name, sub, ct);
}).RequireRateLimiting("auth");

app.MapPost("/api/v1/auth/google/complete", async (GoogleCompleteRequest? input, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (input is null || string.IsNullOrWhiteSpace(input.GoogleSignupToken) || !ValidSlug(input.SchoolSlug) || !registrationRoles.Contains(input.Role))
        return Error(400, "Choose a valid account type to continue.");
    if (string.IsNullOrWhiteSpace(googleClientId))
        return Error(503, "Google sign-in is not configured.");

    var parsed = ReadGoogleSignupToken(input.GoogleSignupToken);
    if (!parsed.Ok) return Error(400, "Google sign-in expired. Please try again.");

    Guid schoolId; bool studentRegistrationEnabled;
    await using (var school = db.CreateCommand("SELECT id,allow_student_registration FROM schools WHERE slug=@slug AND status='active'"))
    {
        school.Parameters.AddWithValue("slug", input.SchoolSlug.Trim().ToLowerInvariant());
        await using var reader = await school.ExecuteReaderAsync(ct);
        if (!await reader.ReadAsync(ct)) return Error(400, "School address is invalid.");
        schoolId = reader.GetGuid(0);
        studentRegistrationEnabled = reader.GetBoolean(1);
    }
    if (input.Role == "student" && !studentRegistrationEnabled)
        return Error(403, "Student self-registration is disabled for this school.");

    await using var connection = await db.OpenConnectionAsync(ct);
    await using var tx = await connection.BeginTransactionAsync(ct);
    Guid userId; string finalName;
    await using (var find = new NpgsqlCommand("SELECT id,name,email_verified_at FROM users WHERE normalized_email=@email FOR UPDATE", connection, tx))
    {
        find.Parameters.AddWithValue("email", NormalizeEmail(parsed.Email));
        await using var reader = await find.ExecuteReaderAsync(ct);
        if (await reader.ReadAsync(ct))
        {
            userId = reader.GetGuid(0);
            finalName = reader.GetString(1);
            var verified = !reader.IsDBNull(2);
            await reader.DisposeAsync();
            if (!verified)
            {
                await using var v = new NpgsqlCommand("UPDATE users SET email_verified_at=now(),updated_at=now() WHERE id=@id", connection, tx);
                v.Parameters.AddWithValue("id", userId);
                await v.ExecuteNonQueryAsync(ct);
            }
        }
        else
        {
            await reader.DisposeAsync();
            userId = Guid.NewGuid();
            finalName = string.IsNullOrWhiteSpace(parsed.Name) ? parsed.Email.Split('@')[0] : parsed.Name.Trim();
            if (finalName.Length > 120) finalName = finalName[..120];
            await InsertUserAsync(connection, tx, userId, finalName, parsed.Email, BCrypt.Net.BCrypt.HashPassword(Guid.NewGuid().ToString("N") + Guid.NewGuid().ToString("N"), 12), ct);
        }
    }

    await using (var member = new NpgsqlCommand("INSERT INTO school_memberships(school_id,user_id,role,status) VALUES(@school,@user,@role,'active') ON CONFLICT DO NOTHING", connection, tx))
    {
        member.Parameters.AddWithValue("school", schoolId);
        member.Parameters.AddWithValue("user", userId);
        member.Parameters.AddWithValue("role", input.Role);
        await member.ExecuteNonQueryAsync(ct);
    }
    await using (var linkCmd = new NpgsqlCommand("INSERT INTO external_logins(id,user_id,provider,provider_subject,email) VALUES(@id,@user,'google',@sub,@email) ON CONFLICT(provider,provider_subject) DO NOTHING", connection, tx))
    {
        linkCmd.Parameters.AddWithValue("id", Guid.NewGuid());
        linkCmd.Parameters.AddWithValue("user", userId);
        linkCmd.Parameters.AddWithValue("sub", parsed.Sub);
        linkCmd.Parameters.AddWithValue("email", parsed.Email);
        await linkCmd.ExecuteNonQueryAsync(ct);
    }
    await tx.CommitAsync(ct);

    var (sessionId, refreshToken) = await IssueSessionAsync(plumaDb, userId, schoolId, input.Role, ct);
    return Results.Ok(MakeToken(userId, finalName, schoolId, input.Role, sessionId, jwtIssuer, jwtAudience, signingKey, lifetimeMinutes, DateTimeOffset.UtcNow, refreshToken));
}).RequireRateLimiting("auth");

app.MapGet("/api/v1/admin/users", async (ClaimsPrincipal principal, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (Role(principal) != "school_admin") return Results.Forbid();
    var schoolId = SchoolId(principal);
    await using var command = db.CreateCommand("""
        SELECT u.id, u.name, u.email, m.role, m.created_at
        FROM school_memberships m
        JOIN users u ON u.id = m.user_id
        WHERE m.school_id = @school AND m.status = 'active' AND u.is_active
        ORDER BY m.created_at DESC NULLS LAST, u.name ASC
        """);
    command.Parameters.AddWithValue("school", schoolId);
    var items = new List<object>();
    await using var reader = await command.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
        items.Add(new
        {
            id = reader.GetGuid(0),
            name = reader.GetString(1),
            email = reader.GetString(2),
            role = reader.GetString(3),
            joinedAt = reader.IsDBNull(4) ? (DateTimeOffset?)null : reader.GetFieldValue<DateTimeOffset>(4)
        });
    }
    return Results.Ok(new { users = items });
}).RequireAuthorization();

var classes = app.MapGroup("/api/v1/classes").RequireAuthorization();
classes.MapGet("/", async (ClaimsPrincipal p, NpgsqlDataSource db, CancellationToken ct) =>
{
    const string sql = """
        SELECT c.id,c.name,c.subject,c.section,c.teacher_id
        FROM classes c WHERE c.school_id=@school AND c.archived_at IS NULL AND
        ((@role IN ('teacher','school_admin') AND (@role='school_admin' OR c.teacher_id=@user)) OR
         (@role='student' AND EXISTS(SELECT 1 FROM enrollments e WHERE e.school_id=c.school_id AND e.class_id=c.id AND e.student_id=@user AND e.status='active')) OR
         (@role='parent' AND EXISTS(SELECT 1 FROM enrollments e JOIN parent_links l ON l.school_id=e.school_id AND l.student_id=e.student_id AND l.parent_id=@user AND l.status='confirmed' AND (l.expires_at IS NULL OR l.expires_at>now()) WHERE e.school_id=c.school_id AND e.class_id=c.id AND e.status='active')))
        ORDER BY c.name
        """;
    await using var command = db.CreateCommand(sql); command.Parameters.AddWithValue("school", SchoolId(p)); command.Parameters.AddWithValue("user", UserId(p)); command.Parameters.AddWithValue("role", Role(p));
    await using var reader = await command.ExecuteReaderAsync(ct); var rows = new List<ClassDto>();
    while (await reader.ReadAsync(ct)) rows.Add(new(reader.GetGuid(0), reader.GetString(1), reader.GetString(2), reader.GetString(3), reader.GetGuid(4)));
    return Results.Ok(rows);
});

classes.MapPost("/", async (ClassCreateRequest? input, ClaimsPrincipal p, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (Role(p) is not ("teacher" or "school_admin")) return Results.Forbid();
    if (input is null || !ValidName(input.Name, 160) || input.Subject?.Length > 100 || input.Section?.Length > 80) return Error(400, "Class name, subject or section is invalid.");
    var id = Guid.NewGuid();
    await using var command = db.CreateCommand("INSERT INTO classes(id,school_id,teacher_id,name,subject,section,grade) VALUES(@id,@school,@teacher,@name,@subject,@section,@grade)");
    command.Parameters.AddWithValue("id", id); command.Parameters.AddWithValue("school", SchoolId(p)); command.Parameters.AddWithValue("teacher", UserId(p)); command.Parameters.AddWithValue("name", input.Name.Trim()); command.Parameters.AddWithValue("subject", input.Subject?.Trim() ?? ""); command.Parameters.AddWithValue("section", input.Section?.Trim() ?? ""); command.Parameters.Add("grade",NpgsqlTypes.NpgsqlDbType.Smallint).Value=(object?)input.Grade??DBNull.Value;
    await command.ExecuteNonQueryAsync(ct); return Results.Created($"/api/v1/classes/{id}", new ClassDto(id,input.Name.Trim(),input.Subject?.Trim()??"",input.Section?.Trim()??"",UserId(p)));
}).RequireAuthorization();

classes.MapPost("/join", async (JoinClassRequest? input, ClaimsPrincipal p, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (Role(p) != "student") return Results.Forbid();
    if (input is null || string.IsNullOrWhiteSpace(input.Code)) return Error(400, "Join code is required.");
    var hash = SHA256.HashData(Encoding.UTF8.GetBytes(input.Code.Trim()));
    await using var connection = await db.OpenConnectionAsync(ct); await using var tx = await connection.BeginTransactionAsync(ct);
    Guid classId;
    await using (var find = new NpgsqlCommand("SELECT class_id FROM class_join_codes WHERE code_hash=@hash AND school_id=@school AND expires_at>now() AND revoked_at IS NULL AND (max_uses IS NULL OR uses<max_uses) FOR UPDATE", connection, tx))
    {
        find.Parameters.AddWithValue("hash", hash); find.Parameters.AddWithValue("school", SchoolId(p)); var result = await find.ExecuteScalarAsync(ct);
        if (result is not Guid id) { await tx.RollbackAsync(ct); return Error(400, "Join code is invalid or expired."); } classId = id;
    }
    await using (var enroll = new NpgsqlCommand("INSERT INTO enrollments(school_id,class_id,student_id,status) VALUES(@school,@class,@student,'active') ON CONFLICT(school_id,class_id,student_id) DO UPDATE SET status='active'", connection, tx))
    { enroll.Parameters.AddWithValue("school", SchoolId(p)); enroll.Parameters.AddWithValue("class", classId); enroll.Parameters.AddWithValue("student", UserId(p)); await enroll.ExecuteNonQueryAsync(ct); }
    await using (var use = new NpgsqlCommand("UPDATE class_join_codes SET uses=uses+1 WHERE code_hash=@hash", connection, tx)) { use.Parameters.AddWithValue("hash", hash); await use.ExecuteNonQueryAsync(ct); }
    await tx.CommitAsync(ct); return Results.Ok(new { classId });
}).RequireAuthorization();

classes.MapPost("/{classId:guid}/join-codes", async (Guid classId, JoinCodeRequest? input, ClaimsPrincipal p, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (Role(p) is not ("teacher" or "school_admin")) return Results.Forbid();
    var expiry = DateTimeOffset.UtcNow.AddHours(Math.Clamp(input?.LifetimeHours ?? 24, 1, 168));
    var code = Convert.ToBase64String(RandomNumberGenerator.GetBytes(24)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    var hash = SHA256.HashData(Encoding.UTF8.GetBytes(code));
    await using var cmd = db.CreateCommand("INSERT INTO class_join_codes(id,school_id,class_id,code_hash,created_by,expires_at,max_uses) SELECT @id,c.school_id,c.id,@hash,@user,@expiry,@max FROM classes c WHERE c.id=@class AND c.school_id=@school AND (@role='school_admin' OR c.teacher_id=@user)");
    cmd.Parameters.AddWithValue("id", Guid.NewGuid()); cmd.Parameters.AddWithValue("school", SchoolId(p)); cmd.Parameters.AddWithValue("class", classId); cmd.Parameters.AddWithValue("hash", hash); cmd.Parameters.AddWithValue("user", UserId(p)); cmd.Parameters.AddWithValue("expiry", expiry); cmd.Parameters.Add("max",NpgsqlTypes.NpgsqlDbType.Integer).Value=(object?)input?.MaxUses??DBNull.Value; cmd.Parameters.AddWithValue("role", Role(p));
    if (await cmd.ExecuteNonQueryAsync(ct) == 0) return Results.NotFound(); return Results.Ok(new { code, expiresAt = expiry });
}).RequireAuthorization();

var tasks = app.MapGroup("/api/v1/tasks").RequireAuthorization();
tasks.MapGet("/", async (ClaimsPrincipal p, NpgsqlDataSource db, CancellationToken ct) =>
{
    const string sql = """
        SELECT t.id,t.class_id,t.title,t.description,t.due_at,t.creator_id
        FROM tasks t WHERE t.school_id=@school AND t.status='published' AND
        ((@role='school_admin') OR (@role='teacher' AND EXISTS(SELECT 1 FROM classes c WHERE c.id=t.class_id AND c.teacher_id=@user)) OR
         EXISTS(SELECT 1 FROM enrollments e WHERE e.school_id=t.school_id AND e.class_id=t.class_id AND e.student_id=@user AND e.status='active') OR
         (@role='parent' AND EXISTS(SELECT 1 FROM enrollments e JOIN parent_links l ON l.school_id=e.school_id AND l.student_id=e.student_id WHERE e.school_id=t.school_id AND e.class_id=t.class_id AND e.status='active' AND l.parent_id=@user AND l.status='confirmed' AND (l.expires_at IS NULL OR l.expires_at>now()))))
        ORDER BY t.due_at NULLS LAST,t.created_at DESC
        """;
    await using var cmd = db.CreateCommand(sql); cmd.Parameters.AddWithValue("school", SchoolId(p)); cmd.Parameters.AddWithValue("user", UserId(p)); cmd.Parameters.AddWithValue("role", Role(p));
    await using var reader = await cmd.ExecuteReaderAsync(ct); var rows = new List<TaskDto>();
    while (await reader.ReadAsync(ct)) rows.Add(new(reader.GetGuid(0),reader.GetGuid(1),reader.GetString(2),reader.GetString(3),reader.IsDBNull(4)?null:reader.GetFieldValue<DateTimeOffset>(4),reader.GetGuid(5)));
    return Results.Ok(rows);
});

classes.MapPost("/{classId:guid}/tasks", async (Guid classId, TaskCreateRequest? input, ClaimsPrincipal p, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (Role(p) is not ("teacher" or "school_admin")) return Results.Forbid();
    if (input is null || !ValidName(input.Title,200) || (input.Description?.Length ?? 0)>20000) return Error(400,"Task title or description is invalid.");
    var id=Guid.NewGuid();
    await using var cmd=db.CreateCommand("INSERT INTO tasks(id,school_id,class_id,creator_id,title,description,due_at,status) SELECT @id,c.school_id,c.id,@user,@title,@description,@due,@status FROM classes c WHERE c.id=@class AND c.school_id=@school AND (@role='school_admin' OR c.teacher_id=@user)");
    cmd.Parameters.AddWithValue("id",id);cmd.Parameters.AddWithValue("class",classId);cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("user",UserId(p));cmd.Parameters.AddWithValue("title",input.Title.Trim());cmd.Parameters.AddWithValue("description",input.Description??"");cmd.Parameters.Add("due",NpgsqlTypes.NpgsqlDbType.TimestampTz).Value=(object?)input.DueAt??DBNull.Value;cmd.Parameters.AddWithValue("status",input.Publish?"published":"draft");cmd.Parameters.AddWithValue("role",Role(p));
    if(await cmd.ExecuteNonQueryAsync(ct)==0)return Results.NotFound(); return Results.Created($"/api/v1/tasks/{id}",new TaskDto(id,classId,input.Title.Trim(),input.Description??"",input.DueAt,UserId(p)));
}).RequireAuthorization();

tasks.MapPost("/{taskId:guid}/submissions", async (Guid taskId, SubmissionRequest? input, ClaimsPrincipal p, NpgsqlDataSource db, CancellationToken ct) =>
{
    if (Role(p)!="student")return Results.Forbid();
    if(input is null || (input.Content?.Length??0)>100000 || (input.Complete&&!input.Submit))return Error(400,"Submission is invalid, too large, or marked complete without submitting.");
    var id=Guid.NewGuid(); var submittedAt=input.Submit?DateTimeOffset.UtcNow:(DateTimeOffset?)null; var completedAt=input.Complete?DateTimeOffset.UtcNow:(DateTimeOffset?)null;
    await using var connection=await db.OpenConnectionAsync(ct); await using var tx=await connection.BeginTransactionAsync(ct);
    await using(var upsert=new NpgsqlCommand("""
        INSERT INTO task_submissions(id,school_id,task_id,student_id,status,content,submitted_at,completed_at)
        SELECT @id,t.school_id,t.id,@student,@status,@content,@submitted,@completed FROM tasks t
        JOIN enrollments e ON e.school_id=t.school_id AND e.class_id=t.class_id AND e.student_id=@student AND e.status='active'
        WHERE t.id=@task AND t.school_id=@school AND t.status='published'
        ON CONFLICT(school_id,task_id,student_id) DO UPDATE SET status=EXCLUDED.status,content=EXCLUDED.content,submitted_at=COALESCE(EXCLUDED.submitted_at,task_submissions.submitted_at),completed_at=COALESCE(EXCLUDED.completed_at,task_submissions.completed_at),version=task_submissions.version+1,updated_at=now()
        RETURNING id,version,submitted_at,completed_at
        """,connection,tx))
    {
        upsert.Parameters.AddWithValue("id",id);upsert.Parameters.AddWithValue("student",UserId(p));upsert.Parameters.AddWithValue("school",SchoolId(p));upsert.Parameters.AddWithValue("task",taskId);upsert.Parameters.AddWithValue("status",input.Submit?"submitted":"inProgress");upsert.Parameters.AddWithValue("content",input.Content??"");upsert.Parameters.Add("submitted",NpgsqlTypes.NpgsqlDbType.TimestampTz).Value=(object?)submittedAt??DBNull.Value;upsert.Parameters.Add("completed",NpgsqlTypes.NpgsqlDbType.TimestampTz).Value=(object?)completedAt??DBNull.Value;
        await using var r=await upsert.ExecuteReaderAsync(ct);if(!await r.ReadAsync(ct)){await tx.RollbackAsync(ct);return Results.NotFound();} id=r.GetGuid(0);var version=r.GetInt32(1);var actualSubmit=r.IsDBNull(2)?(DateTimeOffset?)null:r.GetFieldValue<DateTimeOffset>(2);var actualComplete=r.IsDBNull(3)?(DateTimeOffset?)null:r.GetFieldValue<DateTimeOffset>(3);await r.DisposeAsync();
        await using var history=new NpgsqlCommand("INSERT INTO submission_versions(submission_id,version,content,submitted_at) VALUES(@id,@version,@content,@submitted) ON CONFLICT DO NOTHING",connection,tx);history.Parameters.AddWithValue("id",id);history.Parameters.AddWithValue("version",version);history.Parameters.AddWithValue("content",input.Content??"");history.Parameters.AddWithValue("submitted",(object?)actualSubmit??DBNull.Value);await history.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct);return Results.Ok(new{id,version,status=input.Submit?"submitted":"inProgress",submittedAt=actualSubmit,completedAt=actualComplete});
    }
});

tasks.MapGet("/{taskId:guid}/submissions", async (Guid taskId,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p) is not ("teacher" or "school_admin"))return Results.Forbid();
    await using var cmd=db.CreateCommand("""
       SELECT s.id,s.student_id,u.name,s.status,s.content,s.version,s.submitted_at,s.completed_at,s.score,s.feedback
       FROM task_submissions s JOIN users u ON u.id=s.student_id JOIN tasks t ON t.id=s.task_id AND t.school_id=s.school_id
       JOIN classes c ON c.id=t.class_id AND c.school_id=t.school_id
       WHERE s.school_id=@school AND s.task_id=@task AND (@role='school_admin' OR c.teacher_id=@teacher)
       ORDER BY s.updated_at DESC
       """);cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("task",taskId);cmd.Parameters.AddWithValue("role",Role(p));cmd.Parameters.AddWithValue("teacher",UserId(p));
    await using var r=await cmd.ExecuteReaderAsync(ct);var list=new List<SubmissionDto>();while(await r.ReadAsync(ct))list.Add(new(r.GetGuid(0),r.GetGuid(1),r.GetString(2),r.GetString(3),r.GetString(4),r.GetInt32(5),r.IsDBNull(6)?null:r.GetFieldValue<DateTimeOffset>(6),r.IsDBNull(7)?null:r.GetFieldValue<DateTimeOffset>(7),r.IsDBNull(8)?null:r.GetDecimal(8),r.IsDBNull(9)?null:r.GetString(9)));return Results.Ok(list);
}).RequireAuthorization();

var feed=app.MapGroup("/api/v1/classes/{classId:guid}/feed").RequireAuthorization();
feed.MapGet("/",async(Guid classId,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    const string sql="""
      SELECT f.id,f.kind,f.title,f.body,f.status,f.version,f.published_at
      FROM feed_items f JOIN classes c ON c.id=f.class_id AND c.school_id=f.school_id
      WHERE f.school_id=@school AND f.class_id=@class AND
      ((@role='school_admin') OR (@role='teacher' AND c.teacher_id=@user) OR
       (f.status='published' AND @role='student' AND EXISTS(SELECT 1 FROM enrollments e WHERE e.school_id=f.school_id AND e.class_id=f.class_id AND e.student_id=@user AND e.status='active')) OR
       (f.status='published' AND @role='parent' AND EXISTS(SELECT 1 FROM enrollments e JOIN parent_links l ON l.school_id=e.school_id AND l.student_id=e.student_id WHERE e.school_id=f.school_id AND e.class_id=f.class_id AND e.status='active' AND l.parent_id=@user AND l.status='confirmed' AND (l.expires_at IS NULL OR l.expires_at>now()))))
      ORDER BY f.published_at DESC NULLS LAST,f.created_at DESC
      """;
    await using var cmd=db.CreateCommand(sql);cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("class",classId);cmd.Parameters.AddWithValue("role",Role(p));cmd.Parameters.AddWithValue("user",UserId(p));await using var r=await cmd.ExecuteReaderAsync(ct);var list=new List<object>();while(await r.ReadAsync(ct))list.Add(new{id=r.GetGuid(0),kind=r.GetString(1),title=r.GetString(2),body=r.GetString(3),status=r.GetString(4),version=r.GetInt32(5),publishedAt=r.IsDBNull(6)?(DateTimeOffset?)null:r.GetFieldValue<DateTimeOffset>(6)});return Results.Ok(list);
});
feed.MapPost("/",async(Guid classId,FeedCreateRequest? input,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p) is not ("teacher" or "school_admin"))return Results.Forbid();if(input is null||input.Kind is not ("lesson" or "activity" or "announcement")||!ValidName(input.Title,200)||(input.Body?.Length??0)>100000)return Error(400,"Invalid feed item.");var id=Guid.NewGuid();var status=input.Publish?"published":"draft";
    await using var cmd=db.CreateCommand("INSERT INTO feed_items(id,school_id,class_id,author_id,kind,title,body,status,published_at) SELECT @id,c.school_id,c.id,@user,@kind,@title,@body,@status,CASE WHEN @status='published' THEN now() ELSE NULL END FROM classes c WHERE c.id=@class AND c.school_id=@school AND (@role='school_admin' OR c.teacher_id=@user)");cmd.Parameters.AddWithValue("id",id);cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("class",classId);cmd.Parameters.AddWithValue("user",UserId(p));cmd.Parameters.AddWithValue("kind",input.Kind);cmd.Parameters.AddWithValue("title",input.Title.Trim());cmd.Parameters.AddWithValue("body",input.Body??"");cmd.Parameters.AddWithValue("status",status);cmd.Parameters.AddWithValue("role",Role(p));if(await cmd.ExecuteNonQueryAsync(ct)==0)return Results.NotFound();return Results.Created($"/api/v1/classes/{classId}/feed/{id}",new{id,kind=input.Kind,title=input.Title,status});
}).RequireAuthorization();

var quizzes=app.MapGroup("/api/v1").RequireAuthorization();
quizzes.MapPost("/quizzes",async(QuizCreateRequest? input,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p) is not ("teacher" or "school_admin"))return Results.Forbid();if(input is null||!ValidName(input.Title,200)||input.MaxAttempts is <1 or >10||input.Questions is null||input.Questions.Count is <1 or >100||input.Questions.Any(q=>!ValidName(q.Text,2000)||q.Options is null||q.Options.Count is <2 or >6||q.Options.Any(o=>!ValidName(o,500))||q.CorrectOptionIndex<0||q.CorrectOptionIndex>=q.Options.Count))return Error(400,"Quiz content or attempt policy is invalid.");
    var id=Guid.NewGuid();var questions=input.Questions.Select(q=>new{id=Guid.NewGuid(),text=q.Text.Trim(),options=q.Options,correctOptionIndex=q.CorrectOptionIndex}).ToArray();var json=JsonSerializer.Serialize(questions,new JsonSerializerOptions(JsonSerializerDefaults.Web));
    await using var cmd=db.CreateCommand("INSERT INTO quizzes(id,school_id,class_id,creator_id,title,description,questions,max_attempts,status,published_at) SELECT @id,c.school_id,c.id,@user,@title,@description,@questions,@attempts,'published',now() FROM classes c WHERE c.id=@class AND c.school_id=@school AND (@role='school_admin' OR c.teacher_id=@user)");cmd.Parameters.AddWithValue("id",id);cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("class",input.ClassId);cmd.Parameters.AddWithValue("user",UserId(p));cmd.Parameters.AddWithValue("title",input.Title.Trim());cmd.Parameters.AddWithValue("description",input.Description??"");cmd.Parameters.Add("questions",NpgsqlTypes.NpgsqlDbType.Jsonb).Value=json;cmd.Parameters.AddWithValue("attempts",input.MaxAttempts);cmd.Parameters.AddWithValue("role",Role(p));if(await cmd.ExecuteNonQueryAsync(ct)==0)return Results.NotFound();return Results.Created($"/api/v1/quizzes/{id}",new{id,title=input.Title,classId=input.ClassId,maxAttempts=input.MaxAttempts});
}).RequireAuthorization();

quizzes.MapGet("/classes/{classId:guid}/quizzes",async(Guid classId,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    const string sql="""
      SELECT q.id,q.class_id,q.title,q.description,q.max_attempts,q.questions,q.creator_id
      FROM quizzes q JOIN classes c ON c.id=q.class_id AND c.school_id=q.school_id
      WHERE q.school_id=@school AND q.class_id=@class AND ((@role IN ('teacher','school_admin') AND (@role='school_admin' OR c.teacher_id=@user)) OR (@role='student' AND q.status='published' AND EXISTS(SELECT 1 FROM enrollments e WHERE e.school_id=q.school_id AND e.class_id=q.class_id AND e.student_id=@user AND e.status='active')))
      ORDER BY q.published_at DESC
      """;
    await using var cmd=db.CreateCommand(sql);cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("class",classId);cmd.Parameters.AddWithValue("role",Role(p));cmd.Parameters.AddWithValue("user",UserId(p));await using var r=await cmd.ExecuteReaderAsync(ct);var list=new List<QuizListDto>();while(await r.ReadAsync(ct)){var json=r.GetString(5);if(Role(p)=="student")json=HideAnswerKey(json);list.Add(new(r.GetGuid(0),r.GetGuid(1),r.GetString(2),r.GetString(3),r.GetInt32(4),json));}return Results.Ok(list);
}).RequireAuthorization();

quizzes.MapPost("/quizzes/{quizId:guid}/attempts",async(Guid quizId,QuizAttemptRequest? input,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p)!="student")return Results.Forbid();if(input?.Answers is null)return Error(400,"Answers are required.");await using var connection=await db.OpenConnectionAsync(ct);await using var tx=await connection.BeginTransactionAsync(ct);
    string questionJson;int maxAttempts;Guid classId;await using(var q=new NpgsqlCommand("SELECT questions,max_attempts,class_id FROM quizzes WHERE id=@id AND school_id=@school AND status='published' FOR UPDATE",connection,tx)){q.Parameters.AddWithValue("id",quizId);q.Parameters.AddWithValue("school",SchoolId(p));await using var r=await q.ExecuteReaderAsync(ct);if(!await r.ReadAsync(ct)){await tx.RollbackAsync(ct);return Results.NotFound();}questionJson=r.GetString(0);maxAttempts=r.GetInt32(1);classId=r.GetGuid(2);}
    await using(var membership=new NpgsqlCommand("SELECT EXISTS(SELECT 1 FROM enrollments WHERE school_id=@school AND class_id=@class AND student_id=@student AND status='active')",connection,tx)){membership.Parameters.AddWithValue("school",SchoolId(p));membership.Parameters.AddWithValue("class",classId);membership.Parameters.AddWithValue("student",UserId(p));if(!(bool)(await membership.ExecuteScalarAsync(ct)??false)){await tx.RollbackAsync(ct);return Results.NotFound();}}
    var questions=JsonNode.Parse(questionJson)?.AsArray()??new JsonArray();var validQuestions=questions.Where(q=>q is JsonObject).Cast<JsonObject>().ToList();if(input.Answers.Count!=validQuestions.Count||input.Answers.Select(a=>a.QuestionId).Distinct().Count()!=input.Answers.Count){await tx.RollbackAsync(ct);return Error(400,"Answer set does not match this quiz.");}
    var scoreCorrect=0;foreach(var answer in input.Answers){var q=validQuestions.FirstOrDefault(node=>Guid.TryParse(node["id"]?.GetValue<string>(),out var id)&&id==answer.QuestionId);if(q is null||q["correctOptionIndex"] is null||answer.SelectedOptionIndex<0||answer.SelectedOptionIndex>=(q["options"]?.AsArray().Count??0)){await tx.RollbackAsync(ct);return Error(400,"An answer references an invalid question or option.");}if(q["correctOptionIndex"]!.GetValue<int>()==answer.SelectedOptionIndex)scoreCorrect++;}
    var answersJson=JsonSerializer.Serialize(input.Answers,new JsonSerializerOptions(JsonSerializerDefaults.Web));var attemptId=Guid.NewGuid();int attemptNumber;
    await using(var count=new NpgsqlCommand("SELECT COALESCE(MAX(attempt_number),0)+1 FROM quiz_attempts WHERE school_id=@school AND quiz_id=@quiz AND student_id=@student",connection,tx)){count.Parameters.AddWithValue("school",SchoolId(p));count.Parameters.AddWithValue("quiz",quizId);count.Parameters.AddWithValue("student",UserId(p));attemptNumber=(int)(await count.ExecuteScalarAsync(ct)??1);}
    if(attemptNumber>maxAttempts){await tx.RollbackAsync(ct);return Error(409,"No attempts remain.");}var score=Math.Round((decimal)scoreCorrect/validQuestions.Count*100,2,MidpointRounding.AwayFromZero);await using(var insert=new NpgsqlCommand("INSERT INTO quiz_attempts(id,school_id,quiz_id,student_id,attempt_number,answers,status,score,submitted_at,graded_at) VALUES(@id,@school,@quiz,@student,@number,@answers,'graded',@score,now(),now())",connection,tx)){insert.Parameters.AddWithValue("id",attemptId);insert.Parameters.AddWithValue("school",SchoolId(p));insert.Parameters.AddWithValue("quiz",quizId);insert.Parameters.AddWithValue("student",UserId(p));insert.Parameters.AddWithValue("number",attemptNumber);insert.Parameters.Add("answers",NpgsqlTypes.NpgsqlDbType.Jsonb).Value=answersJson;insert.Parameters.AddWithValue("score",score);await insert.ExecuteNonQueryAsync(ct);}await tx.CommitAsync(ct);return Results.Ok(new{attemptId,attemptNumber,score,band=ScoreBand(score)});
}).RequireAuthorization();

var notes=app.MapGroup("/api/v1/notes").RequireAuthorization();
notes.MapGet("/",async(ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    await using var cmd=db.CreateCommand("""
       SELECT n.id,n.title,n.content,n.class_id,n.visibility,n.created_at,n.updated_at FROM notes n
       WHERE n.school_id=@school AND (n.owner_id=@user OR (n.visibility='class' AND n.class_id IS NOT NULL AND (
         EXISTS(SELECT 1 FROM enrollments e WHERE e.school_id=n.school_id AND e.class_id=n.class_id AND e.student_id=@user AND e.status='active') OR
         EXISTS(SELECT 1 FROM classes c WHERE c.school_id=n.school_id AND c.id=n.class_id AND (@role='school_admin' OR c.teacher_id=@user)))))
       ORDER BY n.updated_at DESC
       """);cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("user",UserId(p));cmd.Parameters.AddWithValue("role",Role(p));await using var r=await cmd.ExecuteReaderAsync(ct);var list=new List<object>();while(await r.ReadAsync(ct))list.Add(new{id=r.GetGuid(0),title=r.GetString(1),content=r.GetString(2),classId=r.IsDBNull(3)?(Guid?)null:r.GetGuid(3),visibility=r.GetString(4),createdAt=r.GetFieldValue<DateTimeOffset>(5),updatedAt=r.GetFieldValue<DateTimeOffset>(6)});return Results.Ok(list);
});
notes.MapPost("/",async(NoteCreateRequest? input,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(input is null||!ValidName(input.Title,200)||(input.Content?.Length??0)>100000||input.Visibility is not ("private" or "class"))return Error(400,"Note data is invalid.");if(input.Visibility=="class"&&input.ClassId is null)return Error(400,"Choose a class for a shared note.");var id=Guid.NewGuid();
    if(input.ClassId is Guid classId)
    {
        await using var allowed=db.CreateCommand("SELECT EXISTS(SELECT 1 FROM classes c WHERE c.id=@class AND c.school_id=@school AND (@role='school_admin' OR c.teacher_id=@user OR EXISTS(SELECT 1 FROM enrollments e WHERE e.school_id=c.school_id AND e.class_id=c.id AND e.student_id=@user AND e.status='active')))");allowed.Parameters.AddWithValue("class",classId);allowed.Parameters.AddWithValue("school",SchoolId(p));allowed.Parameters.AddWithValue("role",Role(p));allowed.Parameters.AddWithValue("user",UserId(p));if(!(bool)(await allowed.ExecuteScalarAsync(ct)??false))return Results.BadRequest(new{error="Class is not available to your school membership."});
    }
    await using var cmd=db.CreateCommand("INSERT INTO notes(id,school_id,owner_id,class_id,title,content,visibility) VALUES(@id,@school,@user,@class,@title,@content,@visibility)");cmd.Parameters.AddWithValue("id",id);cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("user",UserId(p));cmd.Parameters.Add("class",NpgsqlTypes.NpgsqlDbType.Uuid).Value=(object?)input.ClassId??DBNull.Value;cmd.Parameters.AddWithValue("title",input.Title.Trim());cmd.Parameters.AddWithValue("content",input.Content??"");cmd.Parameters.AddWithValue("visibility",input.Visibility);try{await cmd.ExecuteNonQueryAsync(ct);}catch(PostgresException ex)when(ex.SqlState=="23503"){return Error(400,"Class is not part of your active school.");}return Results.Created($"/api/v1/notes/{id}",new{id,title=input.Title,content=input.Content,classId=input.ClassId,visibility=input.Visibility});
}).RequireAuthorization();

var attendance=app.MapGroup("/api/v1").RequireAuthorization();
attendance.MapPost("/classes/{classId:guid}/attendance-sessions",async(Guid classId,AttendanceCreateRequest? input,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p) is not ("teacher" or "school_admin"))return Results.Forbid();if(input is null)return Error(400,"Attendance session date/time is required.");var id=Guid.NewGuid();await using var cmd=db.CreateCommand("INSERT INTO attendance_sessions(id,school_id,class_id,starts_at,created_by) SELECT @id,c.school_id,c.id,@starts,@user FROM classes c WHERE c.id=@class AND c.school_id=@school AND (@role='school_admin' OR c.teacher_id=@user)");cmd.Parameters.AddWithValue("id",id);cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("class",classId);cmd.Parameters.AddWithValue("starts",input.StartsAt);cmd.Parameters.AddWithValue("user",UserId(p));cmd.Parameters.AddWithValue("role",Role(p));if(await cmd.ExecuteNonQueryAsync(ct)==0)return Results.NotFound();return Results.Created($"/api/v1/attendance-sessions/{id}",new{id,classId,startsAt=input.StartsAt});
}).RequireAuthorization();

attendance.MapGet("/classes/{classId:guid}/roster",async(Guid classId,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p) is not ("teacher" or "school_admin"))return Results.Forbid();await using var cmd=db.CreateCommand("SELECT u.id,u.name,u.email FROM enrollments e JOIN users u ON u.id=e.student_id JOIN classes c ON c.id=e.class_id AND c.school_id=e.school_id WHERE e.school_id=@school AND e.class_id=@class AND e.status='active' AND (@role='school_admin' OR c.teacher_id=@user) ORDER BY u.name");cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("class",classId);cmd.Parameters.AddWithValue("role",Role(p));cmd.Parameters.AddWithValue("user",UserId(p));await using var r=await cmd.ExecuteReaderAsync(ct);var list=new List<object>();while(await r.ReadAsync(ct))list.Add(new{id=r.GetGuid(0),name=r.GetString(1),email=r.GetString(2)});return Results.Ok(list);
}).RequireAuthorization();

attendance.MapPost("/attendance/{sessionId:guid}/records",async(Guid sessionId,AttendanceRecordRequest? input,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p) is not ("teacher" or "school_admin"))return Results.Forbid();if(input is null||input.SessionId!=sessionId||input.Status is not ("present" or "late" or "absent" or "excused"))return Error(400,"Attendance status or session id is invalid.");
    await using var connection=await db.OpenConnectionAsync(ct);await using var tx=await connection.BeginTransactionAsync(ct);
    await using(var check=new NpgsqlCommand("SELECT c.teacher_id,EXISTS(SELECT 1 FROM enrollments e WHERE e.school_id=s.school_id AND e.class_id=s.class_id AND e.student_id=@student AND e.status='active'),EXISTS(SELECT 1 FROM attendance_records a WHERE a.session_id=s.id AND a.student_id=@student) FROM attendance_sessions s JOIN classes c ON c.id=s.class_id AND c.school_id=s.school_id WHERE s.id=@session AND s.school_id=@school",connection,tx)){check.Parameters.AddWithValue("student",input.StudentId);check.Parameters.AddWithValue("session",sessionId);check.Parameters.AddWithValue("school",SchoolId(p));await using var r=await check.ExecuteReaderAsync(ct);if(!await r.ReadAsync(ct)||!(Role(p)=="school_admin"||r.GetGuid(0)==UserId(p))||!r.GetBoolean(1)){await tx.RollbackAsync(ct);return Results.NotFound();}var exists=r.GetBoolean(2);await r.DisposeAsync();if(exists&&string.IsNullOrWhiteSpace(input.Reason)){await tx.RollbackAsync(ct);return Error(400,"A reason is required when correcting attendance.");}}
    await using(var upsert=new NpgsqlCommand("INSERT INTO attendance_records(school_id,session_id,student_id,status,updated_by,reason) VALUES(@school,@session,@student,@status,@actor,@reason) ON CONFLICT(session_id,student_id) DO UPDATE SET status=EXCLUDED.status,updated_by=EXCLUDED.updated_by,reason=EXCLUDED.reason,updated_at=now()",connection,tx)){upsert.Parameters.AddWithValue("school",SchoolId(p));upsert.Parameters.AddWithValue("session",sessionId);upsert.Parameters.AddWithValue("student",input.StudentId);upsert.Parameters.AddWithValue("status",input.Status);upsert.Parameters.AddWithValue("actor",UserId(p));upsert.Parameters.AddWithValue("reason",input.Reason??"");await upsert.ExecuteNonQueryAsync(ct);}
    if(!string.IsNullOrWhiteSpace(input.Reason)){await using var audit=new NpgsqlCommand("INSERT INTO audit_events(school_id,actor_id,action,entity_type,entity_id,reason) VALUES(@school,@actor,'attendance_corrected','attendance_session',@session,@reason)",connection,tx);audit.Parameters.AddWithValue("school",SchoolId(p));audit.Parameters.AddWithValue("actor",UserId(p));audit.Parameters.AddWithValue("session",sessionId);audit.Parameters.AddWithValue("reason",input.Reason);await audit.ExecuteNonQueryAsync(ct);}await tx.CommitAsync(ct);return Results.Ok(new{sessionId,studentId=input.StudentId,status=input.Status});
}).RequireAuthorization();

attendance.MapGet("/attendance/me",async(ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p)!="student")return Results.Forbid();await using var cmd=db.CreateCommand("SELECT s.id,c.name,s.starts_at,a.status,a.updated_at FROM attendance_records a JOIN attendance_sessions s ON s.id=a.session_id AND s.school_id=a.school_id JOIN classes c ON c.id=s.class_id AND c.school_id=s.school_id WHERE a.school_id=@school AND a.student_id=@user ORDER BY s.starts_at DESC LIMIT 100");cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("user",UserId(p));await using var r=await cmd.ExecuteReaderAsync(ct);var list=new List<object>();while(await r.ReadAsync(ct))list.Add(new{sessionId=r.GetGuid(0),className=r.GetString(1),startsAt=r.GetFieldValue<DateTimeOffset>(2),status=r.GetString(3),updatedAt=r.GetFieldValue<DateTimeOffset>(4)});return Results.Ok(list);
}).RequireAuthorization();

attendance.MapGet("/parent/students/{studentId:guid}/attendance",async(Guid studentId,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p)!="parent")return Results.Forbid();await using var cmd=db.CreateCommand("SELECT s.id,c.name,s.starts_at,a.status,a.updated_at FROM attendance_records a JOIN attendance_sessions s ON s.id=a.session_id AND s.school_id=a.school_id JOIN classes c ON c.id=s.class_id AND c.school_id=s.school_id JOIN parent_links l ON l.school_id=a.school_id AND l.student_id=a.student_id AND l.parent_id=@parent AND l.status='confirmed' WHERE a.school_id=@school AND a.student_id=@student ORDER BY s.starts_at DESC LIMIT 100");cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("parent",UserId(p));cmd.Parameters.AddWithValue("student",studentId);await using var r=await cmd.ExecuteReaderAsync(ct);var list=new List<object>();while(await r.ReadAsync(ct))list.Add(new{sessionId=r.GetGuid(0),className=r.GetString(1),startsAt=r.GetFieldValue<DateTimeOffset>(2),status=r.GetString(3),updatedAt=r.GetFieldValue<DateTimeOffset>(4)});return Results.Ok(list);
}).RequireAuthorization();

app.MapPost("/api/v1/submissions/{submissionId:guid}/grade", async (Guid submissionId, GradeRequest? input, ClaimsPrincipal p, NpgsqlDataSource db, CancellationToken ct) =>
{
    if(Role(p) is not ("teacher" or "school_admin"))return Results.Forbid();
    if(input is null || input.Score is null || input.Score is <0 or >100 || (input.Feedback?.Length??0)>10000 || string.IsNullOrWhiteSpace(input.Reason))return Error(400,"A valid score, feedback and correction reason are required.");
    await using var connection=await db.OpenConnectionAsync(ct);await using var tx=await connection.BeginTransactionAsync(ct);
    await using(var update=new NpgsqlCommand("""
       UPDATE task_submissions s SET status='graded',score=@score,feedback=@feedback,graded_by=@actor,graded_at=now(),updated_at=now()
       FROM tasks t JOIN classes c ON c.id=t.class_id AND c.school_id=t.school_id
       WHERE s.id=@id AND s.school_id=@school AND t.id=s.task_id AND c.school_id=@school AND (@role='school_admin' OR c.teacher_id=@actor)
       RETURNING s.student_id,s.task_id,s.score,s.graded_at
       """,connection,tx))
    {
        update.Parameters.AddWithValue("score",input.Score.GetValueOrDefault());update.Parameters.AddWithValue("feedback",input.Feedback??"");update.Parameters.AddWithValue("actor",UserId(p));update.Parameters.AddWithValue("id",submissionId);update.Parameters.AddWithValue("school",SchoolId(p));update.Parameters.AddWithValue("role",Role(p));
        await using var r=await update.ExecuteReaderAsync(ct);if(!await r.ReadAsync(ct)){await tx.RollbackAsync(ct);return Results.NotFound();}var student=r.GetGuid(0);var task=r.GetGuid(1);var score=r.GetDecimal(2);var gradedAt=r.GetFieldValue<DateTimeOffset>(3);await r.DisposeAsync();
        await using var audit=new NpgsqlCommand("INSERT INTO audit_events(school_id,actor_id,action,entity_type,entity_id,reason) VALUES(@school,@actor,'grade','submission',@id,@reason)",connection,tx);audit.Parameters.AddWithValue("school",SchoolId(p));audit.Parameters.AddWithValue("actor",UserId(p));audit.Parameters.AddWithValue("id",submissionId);audit.Parameters.AddWithValue("reason",input.Reason);await audit.ExecuteNonQueryAsync(ct);
        await using var notice=new NpgsqlCommand("INSERT INTO notifications(id,school_id,user_id,kind,title,entity_type,entity_id) VALUES(@id,@school,@student,'grade_recorded','A grade was recorded','task',@task)",connection,tx);notice.Parameters.AddWithValue("id",Guid.NewGuid());notice.Parameters.AddWithValue("school",SchoolId(p));notice.Parameters.AddWithValue("student",student);notice.Parameters.AddWithValue("task",task);await notice.ExecuteNonQueryAsync(ct);
        await tx.CommitAsync(ct);return Results.Ok(new{submissionId,score,band=ScoreBand(score),gradedAt});
    }
}).RequireAuthorization();

app.MapPost("/api/v1/parent-links/codes", async (ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p)!="student")return Results.Forbid();var code=Convert.ToBase64String(RandomNumberGenerator.GetBytes(24)).TrimEnd('=').Replace('+','-').Replace('/','_');var hash=SHA256.HashData(Encoding.UTF8.GetBytes(code));var expires=DateTimeOffset.UtcNow.AddHours(24);
    await using var cmd=db.CreateCommand("INSERT INTO parent_link_codes(id,school_id,student_id,code_hash,expires_at) VALUES(@id,@school,@student,@hash,@expires)");cmd.Parameters.AddWithValue("id",Guid.NewGuid());cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("student",UserId(p));cmd.Parameters.AddWithValue("hash",hash);cmd.Parameters.AddWithValue("expires",expires);await cmd.ExecuteNonQueryAsync(ct);return Results.Ok(new{code,expiresAt=expires});
}).RequireAuthorization();

app.MapPost("/api/v1/parent-links/redeem", async (RedeemParentLinkRequest? input,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p)!="parent"||input is null||string.IsNullOrWhiteSpace(input.Code))return Results.Forbid();var hash=SHA256.HashData(Encoding.UTF8.GetBytes(input.Code.Trim()));
    await using var connection=await db.OpenConnectionAsync(ct);await using var tx=await connection.BeginTransactionAsync(ct);Guid codeId,studentId;
    await using(var q=new NpgsqlCommand("SELECT id,student_id FROM parent_link_codes WHERE code_hash=@hash AND school_id=@school AND expires_at>now() AND redeemed_by IS NULL AND revoked_at IS NULL FOR UPDATE",connection,tx)){q.Parameters.AddWithValue("hash",hash);q.Parameters.AddWithValue("school",SchoolId(p));await using var r=await q.ExecuteReaderAsync(ct);if(!await r.ReadAsync(ct)){await tx.RollbackAsync(ct);return Error(400,"Parent link code is invalid or expired.");}codeId=r.GetGuid(0);studentId=r.GetGuid(1);}
    var linkId=Guid.NewGuid();await using(var insert=new NpgsqlCommand("INSERT INTO parent_links(id,school_id,parent_id,student_id,status,expires_at) VALUES(@id,@school,@parent,@student,'pending',now()+interval '24 hours') ON CONFLICT DO NOTHING",connection,tx)){insert.Parameters.AddWithValue("id",linkId);insert.Parameters.AddWithValue("school",SchoolId(p));insert.Parameters.AddWithValue("parent",UserId(p));insert.Parameters.AddWithValue("student",studentId);if(await insert.ExecuteNonQueryAsync(ct)==0){await tx.RollbackAsync(ct);return Results.Conflict(new{error="A link already exists."});}}
    await using(var update=new NpgsqlCommand("UPDATE parent_link_codes SET redeemed_by=@parent,redeemed_at=now() WHERE id=@id",connection,tx)){update.Parameters.AddWithValue("parent",UserId(p));update.Parameters.AddWithValue("id",codeId);await update.ExecuteNonQueryAsync(ct);}await tx.CommitAsync(ct);return Results.Ok(new{linkId,status="pending_confirmation"});
}).RequireAuthorization();

app.MapPost("/api/v1/parent-links/{linkId:guid}/confirm",async(Guid linkId,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p)!="student")return Results.Forbid();await using var cmd=db.CreateCommand("UPDATE parent_links SET status='confirmed',confirmed_by=@actor,confirmed_at=now(),expires_at=NULL WHERE id=@id AND school_id=@school AND student_id=@actor AND status='pending' AND expires_at>now()");cmd.Parameters.AddWithValue("id",linkId);cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("actor",UserId(p));return await cmd.ExecuteNonQueryAsync(ct)==0?Results.NotFound():Results.Ok(new{linkId,status="confirmed"});
}).RequireAuthorization();

app.MapGet("/api/v1/parent-links/pending",async(ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p)!="student")return Results.Forbid();await using var cmd=db.CreateCommand("SELECT l.id,l.parent_id,u.name,u.email,l.expires_at FROM parent_links l JOIN users u ON u.id=l.parent_id WHERE l.school_id=@school AND l.student_id=@student AND l.status='pending' AND l.expires_at>now() ORDER BY l.created_at DESC");cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("student",UserId(p));await using var r=await cmd.ExecuteReaderAsync(ct);var list=new List<PendingParentLinkDto>();while(await r.ReadAsync(ct))list.Add(new(r.GetGuid(0),r.GetGuid(1),r.GetString(2),r.GetString(3),r.IsDBNull(4)?null:r.GetFieldValue<DateTimeOffset>(4)));return Results.Ok(list);
}).RequireAuthorization();

app.MapPost("/api/v1/parent-links/{linkId:guid}/revoke",async(Guid linkId,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    var role=Role(p);if(role is not ("student" or "parent" or "school_admin"))return Results.Forbid();
    await using var cmd=db.CreateCommand("UPDATE parent_links SET status='revoked',revoked_at=now() WHERE id=@id AND school_id=@school AND status IN ('pending','confirmed') AND (@role='school_admin' OR parent_id=@user OR student_id=@user)");cmd.Parameters.AddWithValue("id",linkId);cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("role",role);cmd.Parameters.AddWithValue("user",UserId(p));return await cmd.ExecuteNonQueryAsync(ct)==0?Results.NotFound():Results.NoContent();
}).RequireAuthorization();

app.MapGet("/api/v1/parent/students",async(ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p)!="parent")return Results.Forbid();await using var cmd=db.CreateCommand("SELECT DISTINCT u.id,u.name,u.email FROM parent_links l JOIN users u ON u.id=l.student_id WHERE l.school_id=@school AND l.parent_id=@parent AND l.status='confirmed' AND (l.expires_at IS NULL OR l.expires_at>now()) ORDER BY u.name");cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("parent",UserId(p));await using var r=await cmd.ExecuteReaderAsync(ct);var list=new List<LinkedStudentDto>();while(await r.ReadAsync(ct))list.Add(new(r.GetGuid(0),r.GetString(1),r.GetString(2)));return Results.Ok(list);
}).RequireAuthorization();

app.MapGet("/api/v1/parent/students/{studentId:guid}/progress",async(Guid studentId,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p)!="parent")return Results.Forbid();
    const string sql="""
      SELECT t.id,t.title,t.due_at,s.status,s.submitted_at,s.completed_at,s.score,s.feedback,s.graded_at
      FROM tasks t JOIN enrollments e ON e.school_id=t.school_id AND e.class_id=t.class_id AND e.student_id=@student AND e.status='active'
      JOIN parent_links pl ON pl.school_id=t.school_id AND pl.student_id=@student AND pl.parent_id=@parent AND pl.status='confirmed' AND (pl.expires_at IS NULL OR pl.expires_at>now())
      LEFT JOIN task_submissions s ON s.school_id=t.school_id AND s.task_id=t.id AND s.student_id=@student
      WHERE t.school_id=@school AND t.status='published' ORDER BY t.due_at NULLS LAST
      """;
    await using var cmd=db.CreateCommand(sql);cmd.Parameters.AddWithValue("student",studentId);cmd.Parameters.AddWithValue("parent",UserId(p));cmd.Parameters.AddWithValue("school",SchoolId(p));await using var reader=await cmd.ExecuteReaderAsync(ct);var result=new List<ParentTaskStatus>();var now=DateTimeOffset.UtcNow;
    while(await reader.ReadAsync(ct)){var due=reader.IsDBNull(2)?(DateTimeOffset?)null:reader.GetFieldValue<DateTimeOffset>(2);var submissionStatus=reader.IsDBNull(3)?null:reader.GetString(3);var submitted=reader.IsDBNull(4)?(DateTimeOffset?)null:reader.GetFieldValue<DateTimeOffset>(4);var completed=reader.IsDBNull(5)?(DateTimeOffset?)null:reader.GetFieldValue<DateTimeOffset>(5);var score=reader.IsDBNull(6)?(decimal?)null:reader.GetDecimal(6);var status=DeriveParentStatus(due,submissionStatus,submitted,completed,score,now);result.Add(new(reader.GetGuid(0),reader.GetString(1),due,status,score,score is null?null:ScoreBand(score.Value),reader.IsDBNull(7)?null:reader.GetString(7),submitted));}
    return Results.Ok(result);
}).RequireAuthorization();

app.MapGet("/api/v1/parent/students/{studentId:guid}/quiz-progress",async(Guid studentId,ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    if(Role(p)!="parent")return Results.Forbid();
    const string sql="""
      SELECT q.id,q.title,q.published_at,a.status,a.score,a.submitted_at,a.attempt_number,q.max_attempts
      FROM quizzes q
      JOIN enrollments e ON e.school_id=q.school_id AND e.class_id=q.class_id AND e.student_id=@student AND e.status='active'
      JOIN parent_links l ON l.school_id=q.school_id AND l.student_id=@student AND l.parent_id=@parent AND l.status='confirmed' AND (l.expires_at IS NULL OR l.expires_at>now())
      LEFT JOIN LATERAL (SELECT qa.status,qa.score,qa.submitted_at,qa.attempt_number FROM quiz_attempts qa WHERE qa.school_id=q.school_id AND qa.quiz_id=q.id AND qa.student_id=@student ORDER BY qa.attempt_number DESC LIMIT 1) a ON TRUE
      WHERE q.school_id=@school AND q.status='published' ORDER BY q.published_at DESC
      """;
    await using var cmd=db.CreateCommand(sql);cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("parent",UserId(p));cmd.Parameters.AddWithValue("student",studentId);await using var r=await cmd.ExecuteReaderAsync(ct);var list=new List<object>();
    while(await r.ReadAsync(ct)){var score=r.IsDBNull(4)?(decimal?)null:r.GetDecimal(4);var attempt=r.IsDBNull(6)?(int?)null:r.GetInt32(6);var status=r.IsDBNull(3)?"Not started / Upcoming":score is not null?(score<75?"Graded / Failed":"Graded"):"Submitted / Awaiting grade";list.Add(new{quizId=r.GetGuid(0),title=r.GetString(1),publishedAt=r.IsDBNull(2)?(DateTimeOffset?)null:r.GetFieldValue<DateTimeOffset>(2),status,score,band=score is null?null:ScoreBand(score.Value),submittedAt=r.IsDBNull(5)?(DateTimeOffset?)null:r.GetFieldValue<DateTimeOffset>(5),attemptNumber=attempt,maxAttempts=r.GetInt32(7)});}return Results.Ok(list);
}).RequireAuthorization();

app.MapGet("/api/v1/notifications",async(ClaimsPrincipal p,NpgsqlDataSource db,CancellationToken ct)=>
{
    await using var cmd=db.CreateCommand("SELECT id,kind,title,entity_type,entity_id,created_at,read_at FROM notifications WHERE school_id=@school AND user_id=@user ORDER BY created_at DESC LIMIT 100");cmd.Parameters.AddWithValue("school",SchoolId(p));cmd.Parameters.AddWithValue("user",UserId(p));await using var r=await cmd.ExecuteReaderAsync(ct);var list=new List<object>();while(await r.ReadAsync(ct))list.Add(new{id=r.GetGuid(0),kind=r.GetString(1),title=r.GetString(2),entityType=r.IsDBNull(3)?null:r.GetString(3),entityId=r.IsDBNull(4)?(Guid?)null:r.GetGuid(4),createdAt=r.GetFieldValue<DateTimeOffset>(5),readAt=r.IsDBNull(6)?(DateTimeOffset?)null:r.GetFieldValue<DateTimeOffset>(6)});return Results.Ok(list);
}).RequireAuthorization();

app.Run();

static async Task InsertUserAsync(NpgsqlConnection connection,NpgsqlTransaction tx,Guid id,string name,string email,string passwordHash,CancellationToken ct)
{
    await using var command=new NpgsqlCommand("INSERT INTO users(id,name,email,normalized_email,password_hash,email_verified_at) VALUES(@id,@name,@email,@normalized,@hash,now())",connection,tx);command.Parameters.AddWithValue("id",id);command.Parameters.AddWithValue("name",name);command.Parameters.AddWithValue("email",email.Trim());command.Parameters.AddWithValue("normalized",NormalizeEmail(email));command.Parameters.AddWithValue("hash",passwordHash);await command.ExecuteNonQueryAsync(ct);
}
static string NormalizeEmail(string email)=>email.Trim().ToLowerInvariant();
static bool ValidEmail(string? email)=>!string.IsNullOrWhiteSpace(email)&&email.Length<=254&&Regex.IsMatch(email,@"^[^\s@]+@[^\s@]+\.[^\s@]+$");
static bool ValidName(string? value,int max)=>!string.IsNullOrWhiteSpace(value)&&value.Trim().Length<=max;
static bool ValidSlug(string? value)=>!string.IsNullOrWhiteSpace(value)&&Regex.IsMatch(value,@"^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$");
static bool StrongPassword(string? value)=>value is not null&&value.Length>=10&&Encoding.UTF8.GetByteCount(value)<=72&&value.Any(char.IsUpper)&&value.Any(char.IsLower)&&value.Any(char.IsDigit);
static bool FixedEquals(string a,string b){var aa=SHA256.HashData(Encoding.UTF8.GetBytes(a));var bb=SHA256.HashData(Encoding.UTF8.GetBytes(b));return CryptographicOperations.FixedTimeEquals(aa,bb);}
static byte[] HashOtp(string code,string secret,string purpose)
{
    var key=SHA256.HashData(Encoding.UTF8.GetBytes("pluma-"+purpose+"|"+secret));
    using var hmac=new HMACSHA256(key);
    return hmac.ComputeHash(Encoding.UTF8.GetBytes(code));
}
static Guid UserId(ClaimsPrincipal p)=>Guid.Parse(p.FindFirstValue(JwtRegisteredClaimNames.Sub)!);
static Guid SchoolId(ClaimsPrincipal p)=>Guid.Parse(p.FindFirstValue("school")!);
static Guid SessionId(ClaimsPrincipal p)=>Guid.Parse(p.FindFirstValue("sid")!);
static string Role(ClaimsPrincipal p)=>p.FindFirstValue("role")??"";
static bool HasRole(ClaimsPrincipal p,params string[] roles)=>roles.Contains(Role(p),StringComparer.Ordinal);
static IResult Error(int status,string message)=>Results.Json(new{error=message},statusCode:status);
static IResult TooManyAttempts(TimeSpan remaining)
{
    var wait = Math.Max(1, (int)Math.Ceiling(remaining.TotalMinutes));
    var retryAfter = Math.Max(1, (int)Math.Ceiling(remaining.TotalSeconds)).ToString();
    return new RetryAfterResult(retryAfter,
        new { error = $"Too many failed attempts. Try again in {wait} minute{(wait == 1 ? "" : "s")}." });
}

static async Task<(Guid SessionId,string RefreshToken)> IssueSessionAsync(NpgsqlDataSource db,Guid userId,Guid schoolId,string role,CancellationToken ct)
{
    var sessionId=Guid.NewGuid();
    var refreshToken=Convert.ToBase64String(RandomNumberGenerator.GetBytes(48)).TrimEnd('=').Replace('+','-').Replace('/','_');
    var refreshHash=SHA256.HashData(Encoding.UTF8.GetBytes(refreshToken));
    await using var command=db.CreateCommand("""
        INSERT INTO auth_sessions(id,user_id,school_id,role,refresh_hash,expires_at)
        VALUES(@id,@user,@school,@role,@hash,now()+interval '14 days')
        """);
    command.Parameters.AddWithValue("id",sessionId);
    command.Parameters.AddWithValue("user",userId);
    command.Parameters.AddWithValue("school",schoolId);
    command.Parameters.AddWithValue("role",role);
    command.Parameters.AddWithValue("hash",refreshHash);
    await command.ExecuteNonQueryAsync(ct);
    return (sessionId,refreshToken);
}
static string CreateRefreshToken()=>Convert.ToBase64String(RandomNumberGenerator.GetBytes(48)).TrimEnd('=').Replace('+','-').Replace('/','_');
static async Task InsertSessionAsync(NpgsqlConnection connection,NpgsqlTransaction tx,Guid sessionId,Guid userId,Guid schoolId,string role,string refreshToken,CancellationToken ct)
{
    var refreshHash=SHA256.HashData(Encoding.UTF8.GetBytes(refreshToken));
    await using var command=new NpgsqlCommand("""
        INSERT INTO auth_sessions(id,user_id,school_id,role,refresh_hash,expires_at)
        VALUES(@id,@user,@school,@role,@hash,now()+interval '14 days')
        """,connection,tx);
    command.Parameters.AddWithValue("id",sessionId);
    command.Parameters.AddWithValue("user",userId);
    command.Parameters.AddWithValue("school",schoolId);
    command.Parameters.AddWithValue("role",role);
    command.Parameters.AddWithValue("hash",refreshHash);
    await command.ExecuteNonQueryAsync(ct);
}
static object MakeToken(Guid userId,string name,Guid schoolId,string role,Guid sessionId,string issuer,string audience,SymmetricSecurityKey key,int lifetimeMinutes,DateTimeOffset now,string refreshToken)
{
    var expires=now.AddMinutes(lifetimeMinutes);
    var creds=new SigningCredentials(key,SecurityAlgorithms.HmacSha256);
    var token=new JwtSecurityToken(issuer,audience,new[]{
        new Claim(JwtRegisteredClaimNames.Sub,userId.ToString()),
        new Claim("name",name),
        new Claim("school",schoolId.ToString()),
        new Claim("role",role),
        new Claim("sid",sessionId.ToString())
    },now.UtcDateTime,expires.UtcDateTime,creds);
    return new{token=new JwtSecurityTokenHandler().WriteToken(token),refreshToken,expiresAt=expires,user=new{id=userId,name,schoolId,role}};
}
static string ScoreBand(decimal score)=>score>=90?"Excellent":score>=85?"Very Satisfactory":score>=80?"Satisfactory":score>=75?"Passed":"Failed";
static string HideAnswerKey(string questionsJson)
{
    var questions=JsonNode.Parse(questionsJson)?.AsArray()??new JsonArray();
    foreach(var question in questions.OfType<JsonObject>())question.Remove("correctOptionIndex");
    return questions.ToJsonString(new JsonSerializerOptions(JsonSerializerDefaults.Web));
}
static string DeriveParentStatus(DateTimeOffset? due,string? submissionStatus,DateTimeOffset? submitted,DateTimeOffset? completed,decimal? score,DateTimeOffset now)
{
    if(score is not null)return score<75?"Graded / Failed":"Graded";
    if(submitted is not null)return completed is null?"Not complete":"Submitted / Awaiting grade";
    if(due is null||due>now)return submissionStatus=="inProgress"?"Not complete":"Not started / Upcoming";
    return "Missing";
}

sealed class RetryAfterResult(string retryAfter, object payload) : IResult
{
    public async Task ExecuteAsync(HttpContext ctx)
    {
        ctx.Response.StatusCode = StatusCodes.Status429TooManyRequests;
        ctx.Response.Headers.RetryAfter = retryAfter;
        await ctx.Response.WriteAsJsonAsync(payload);
    }
}

sealed record LoginFailureState(int Failures,int LockoutLevel,DateTimeOffset LockedUntil,DateTimeOffset LastFailure);
