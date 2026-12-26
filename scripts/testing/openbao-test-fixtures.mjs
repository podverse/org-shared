import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export const MOCK = {
  username: "mock-browserstack-user-not-real",
  accessKey: "mock-browserstack-key-not-real",
  unmapped: "mock-unmapped-value-not-real",
  requestToken: "mock-actions-request-token",
  oidcJwt: "mock-oidc-jwt",
  clientToken: "mock-openbao-client-token",
  bodyLeak: "mock-error-body-must-not-leak",
};

export const DEFAULT_ROLE = "podverse-ci-on-demand-e2e";
export const DEFAULT_PATH = "secret/ci/podverse/providers/browserstack";

function sendJson(response, status, payload) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(payload));
}

function sendRaw(response, status, body, contentType = "application/json") {
  response.writeHead(status, { "content-type": contentType });
  response.end(body);
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

export async function startMockOpenBao(t, options = {}) {
  const requests = [];
  const clientToken = options.clientToken ?? MOCK.clientToken;
  const requestToken = options.requestToken ?? MOCK.requestToken;
  const oidcToken = options.oidcToken ?? MOCK.oidcJwt;
  const audience = options.audience ?? "openbao";
  const role = options.expectedRole ?? null;
  const data = options.data ?? {
    username: MOCK.username,
    access_key: MOCK.accessKey,
    unmapped_key: MOCK.unmapped,
  };
  const secretPath = options.secretPath ?? DEFAULT_PATH;

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    requests.push({ method: request.method, path: url.pathname });

    if (request.method === "GET" && url.pathname === "/oidc") {
      if (request.headers.authorization !== `Bearer ${requestToken}`) {
        sendJson(response, 401, { errors: [MOCK.bodyLeak] });
        return;
      }
      if (url.searchParams.get("audience") !== audience) {
        sendJson(response, 400, { errors: [MOCK.bodyLeak] });
        return;
      }
      if (options.oidcRaw !== undefined) {
        sendRaw(response, options.oidcStatus ?? 200, options.oidcRaw);
        return;
      }
      if ((options.oidcStatus ?? 200) !== 200) {
        sendJson(
          response,
          options.oidcStatus,
          options.oidcBody ?? { errors: [MOCK.bodyLeak] },
        );
        return;
      }
      sendJson(response, 200, options.oidcBody ?? { value: oidcToken });
      return;
    }

    if (request.method === "POST" && url.pathname === "/v1/auth/jwt/login") {
      const body = await readBody(request);
      if ((options.loginStatus ?? 200) !== 200) {
        if (options.loginRaw !== undefined) {
          sendRaw(response, options.loginStatus, options.loginRaw);
        } else {
          sendJson(
            response,
            options.loginStatus,
            options.loginBody ?? { errors: [MOCK.bodyLeak] },
          );
        }
        return;
      }
      let parsed = null;
      try {
        parsed = JSON.parse(body);
      } catch {
        sendJson(response, 400, { errors: [MOCK.bodyLeak] });
        return;
      }
      if (
        !parsed ||
        parsed.jwt !== oidcToken ||
        (role && parsed.role !== role)
      ) {
        sendJson(response, 403, { errors: [MOCK.bodyLeak] });
        return;
      }
      if (options.loginRaw !== undefined) {
        sendRaw(response, 200, options.loginRaw);
        return;
      }
      sendJson(
        response,
        200,
        options.loginBody ?? { auth: { client_token: clientToken } },
      );
      return;
    }

    if (
      request.method === "GET" &&
      url.pathname.startsWith("/v1/secret/data/")
    ) {
      if (request.headers["x-vault-token"] !== clientToken) {
        sendJson(response, 403, { errors: [MOCK.bodyLeak] });
        return;
      }
      if (
        url.pathname !==
        `/v1/secret/data/${secretPath.replace(/^secret\//, "")}`
      ) {
        sendJson(response, 404, { errors: [MOCK.bodyLeak] });
        return;
      }
      if (options.kvRaw !== undefined) {
        sendRaw(response, options.kvStatus ?? 200, options.kvRaw);
        return;
      }
      if ((options.kvStatus ?? 200) !== 200) {
        sendJson(
          response,
          options.kvStatus,
          options.kvBody ?? { errors: [MOCK.bodyLeak] },
        );
        return;
      }
      sendJson(
        response,
        200,
        options.kvBody ?? { data: { data, metadata: { version: 1 } } },
      );
      return;
    }

    sendJson(response, 404, { errors: [MOCK.bodyLeak] });
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return { baseUrl, requests };
}

export function makeTempDir(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "openbao-secrets-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function baseEnv(home, extra = {}) {
  return {
    PATH: process.env.PATH || "",
    HOME: home,
    ...extra,
  };
}

export function recorderChild(dir, fields) {
  const resultPath = path.join(dir, "child-result.json");
  const script = `
const fs = require('node:fs');
const fields = ${JSON.stringify(fields)};
const result = {};
for (const field of fields) {
  result[field] = Object.hasOwn(process.env, field) ? process.env[field] : null;
}
fs.writeFileSync(${JSON.stringify(resultPath)}, JSON.stringify(result));
process.stdout.write('child-ok\\n');
`;
  return { args: [process.execPath, "-e", script], resultPath };
}

export function writeProviderManifest(dir, providers) {
  const file = path.join(dir, "device-cloud-manifest.json");
  writeFileSync(file, JSON.stringify({ providers }, null, 2));
  return file;
}
