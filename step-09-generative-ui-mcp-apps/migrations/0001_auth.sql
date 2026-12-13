CREATE TABLE IF NOT EXISTS "user" (
  "id" text not null primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" integer not null,
  "image" text,
  "createdAt" integer not null,
  "updatedAt" integer not null
);

CREATE TABLE IF NOT EXISTS "session" (
  "id" text not null primary key,
  "expiresAt" integer not null,
  "token" text not null unique,
  "createdAt" integer not null,
  "updatedAt" integer not null,
  "ipAddress" text,
  "userAgent" text,
  "userId" text not null,
  "activeOrganizationId" text
);

CREATE TABLE IF NOT EXISTS "account" (
  "id" text not null primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" text not null,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" integer,
  "refreshTokenExpiresAt" integer,
  "scope" text,
  "password" text,
  "createdAt" integer not null,
  "updatedAt" integer not null
);

CREATE TABLE IF NOT EXISTS "verification" (
  "id" text not null primary key,
  "identifier" text not null,
  "value" text not null,
  "expiresAt" integer not null,
  "createdAt" integer not null,
  "updatedAt" integer not null
);

CREATE TABLE IF NOT EXISTS "jwks" (
  "id" text not null primary key,
  "publicKey" text not null,
  "privateKey" text not null,
  "createdAt" integer not null,
  "expiresAt" integer,
  "alg" text,
  "crv" text
);

CREATE TABLE IF NOT EXISTS "organization" (
  "id" text not null primary key,
  "name" text not null,
  "slug" text not null unique,
  "logo" text,
  "createdAt" integer not null,
  "metadata" text
);

CREATE TABLE IF NOT EXISTS "member" (
  "id" text not null primary key,
  "organizationId" text not null,
  "userId" text not null,
  "role" text not null,
  "createdAt" integer not null
);

CREATE TABLE IF NOT EXISTS "invitation" (
  "id" text not null primary key,
  "organizationId" text not null,
  "email" text not null,
  "role" text,
  "status" text not null,
  "expiresAt" integer not null,
  "createdAt" integer not null,
  "inviterId" text not null
);

CREATE TABLE IF NOT EXISTS "oauthClient" (
  "id" text not null primary key,
  "clientId" text not null unique,
  "clientSecret" text,
  "clientDiscoveryId" text,
  "disabled" integer,
  "skipConsent" integer,
  "enableEndSession" integer,
  "subjectType" text,
  "scopes" text,
  "clientCredentialsScopes" text,
  "userId" text,
  "createdAt" integer,
  "updatedAt" integer,
  "name" text,
  "uri" text,
  "icon" text,
  "contacts" text,
  "tos" text,
  "policy" text,
  "softwareId" text,
  "softwareVersion" text,
  "softwareStatement" text,
  "redirectUris" text not null,
  "postLogoutRedirectUris" text,
  "backchannelLogoutUri" text,
  "backchannelLogoutSessionRequired" integer,
  "tokenEndpointAuthMethod" text,
  "applicationType" text,
  "jwks" text,
  "jwksUri" text,
  "grantTypes" text,
  "responseTypes" text,
  "requirePKCE" integer,
  "dpopBoundAccessTokens" integer,
  "referenceId" text,
  "metadata" text
);

CREATE TABLE IF NOT EXISTS "oauthResource" (
  "id" text not null primary key,
  "identifier" text not null unique,
  "name" text not null,
  "accessTokenTtl" integer,
  "refreshTokenTtl" integer,
  "signingAlgorithm" text,
  "signingKeyId" text,
  "allowedScopes" text,
  "customClaims" text,
  "dpopBoundAccessTokensRequired" integer,
  "disabled" integer,
  "createdAt" integer,
  "updatedAt" integer,
  "policyVersion" integer,
  "metadata" text
);

CREATE TABLE IF NOT EXISTS "oauthClientResource" (
  "id" text not null primary key,
  "clientId" text not null,
  "resourceId" text not null,
  "metadata" text,
  "createdAt" integer
);

CREATE TABLE IF NOT EXISTS "oauthRefreshToken" (
  "id" text not null primary key,
  "token" text not null unique,
  "clientId" text not null,
  "sessionId" text,
  "userId" text not null,
  "referenceId" text,
  "authorizationCodeId" text,
  "resources" text,
  "requestedUserInfoClaims" text,
  "expiresAt" integer,
  "createdAt" integer,
  "revoked" integer,
  "rotatedAt" integer,
  "rotationReplayResponse" text,
  "rotationReplayExpiresAt" integer,
  "authTime" integer,
  "confirmation" text,
  "scopes" text not null
);

CREATE TABLE IF NOT EXISTS "oauthAccessToken" (
  "id" text not null primary key,
  "token" text unique,
  "clientId" text not null,
  "sessionId" text,
  "userId" text,
  "referenceId" text,
  "authorizationCodeId" text,
  "resources" text,
  "requestedUserInfoClaims" text,
  "refreshId" text,
  "expiresAt" integer,
  "createdAt" integer,
  "revoked" integer,
  "confirmation" text,
  "scopes" text not null
);

CREATE TABLE IF NOT EXISTS "oauthConsent" (
  "id" text not null primary key,
  "clientId" text not null,
  "userId" text,
  "referenceId" text,
  "resources" text,
  "requestedUserInfoClaims" text,
  "scopes" text not null,
  "createdAt" integer,
  "updatedAt" integer
);

CREATE TABLE IF NOT EXISTS "oauthClientAssertion" (
  "id" text not null primary key,
  "expiresAt" integer not null
);
