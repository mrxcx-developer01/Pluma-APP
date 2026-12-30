using Npgsql;

var builder = WebApplication.CreateBuilder(args);

// 1. Allow your frontend website to talk to this backend
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
        policy.AllowAnyOrigin()
              .AllowAnyMethod()
              .AllowAnyHeader());
});

var app = builder.Build();
app.UseCors("AllowFrontend");

// 2. Test endpoint that connects to plumaDB
app.MapGet("/api/health", async (IConfiguration config) =>
{
    var connectionString = config.GetConnectionString("Pluma");
    await using var connection = new NpgsqlConnection(connectionString);
    await connection.OpenAsync();
    return Results.Ok(new { message = "Backend is healthy and connected to plumaDB!" });
});
app.Run();
