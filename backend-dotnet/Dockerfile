# The API as a container image. Build from this folder:
#   docker build -t nobacklog-api backend-dotnet
# Settings come from environment variables (see deploy/compose.yaml); no
# appsettings file is copied in (.dockerignore keeps them out).

FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
# Restore first, so the package layer is reused until the project file changes.
COPY NoBacklog.Api.csproj ./
RUN dotnet restore
COPY . ./
RUN dotnet publish -c Release -o /app --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
# The folder for data protection keys (DataProtection:KeysDirectory), owned by
# the image's non-root user so a volume mounted there is writable.
RUN mkdir -p /data/keys && chown -R $APP_UID /data
COPY --from=build /app ./
USER $APP_UID
# The image listens on 8080 (ASPNETCORE_HTTP_PORTS); TLS ends at the proxy.
EXPOSE 8080
ENTRYPOINT ["dotnet", "NoBacklog.Api.dll"]
