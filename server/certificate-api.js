require("dotenv").config();

const http = require("node:http");
const Busboy = require("busboy");
const {
  CertificateError,
  MAX_CERTIFICATE_BYTES,
  uploadCertificate,
  retrieveCertificate,
  verifyCertificate,
} = require("./certificates");

function json(response, status, value) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

function readPdf(request) {
  return new Promise((resolve, reject) => {
    let parser;
    try {
      parser = Busboy({
        headers: request.headers,
        limits: { files: 1, fileSize: MAX_CERTIFICATE_BYTES, fields: 0 },
      });
    } catch {
      reject(new CertificateError("Expected a multipart PDF upload."));
      return;
    }

    let file;
    let failed = false;
    parser.on("file", (_field, stream, info) => {
      if (file || _field !== "file") {
        stream.resume();
        failed = true;
        return;
      }
      const chunks = [];
      file = { filename: info.filename, chunks };
      stream.on("data", chunk => chunks.push(chunk));
      stream.on("limit", () => { failed = true; });
    });
    parser.on("filesLimit", () => { failed = true; });
    parser.on("fieldsLimit", () => { failed = true; });
    parser.on("error", () => reject(new CertificateError("Malformed multipart upload.")));
    parser.on("close", () => {
      if (failed) reject(new CertificateError("Upload must contain one PDF of at most 5 MiB.", 413));
      else if (!file) reject(new CertificateError("Missing certificate file."));
      else resolve({ bytes: Buffer.concat(file.chunks), filename: file.filename });
    });
    request.pipe(parser);
  });
}

function createServer(dependencies = {}) {
  const upload = dependencies.uploadCertificate || uploadCertificate;
  const retrieve = dependencies.retrieveCertificate || retrieveCertificate;
  const verify = dependencies.verifyCertificate || verifyCertificate;

  return http.createServer(async (request, response) => {
    const origin = process.env.CERTIFICATE_ALLOWED_ORIGIN;
    if (request.headers.origin && request.headers.origin !== origin) {
      json(response, 403, { error: "Browser origin is not allowed." });
      return;
    }
    if (origin && request.headers.origin === origin) {
      response.setHeader("Access-Control-Allow-Origin", origin);
      response.setHeader("Vary", "Origin");
      response.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      response.setHeader("Access-Control-Allow-Headers", "Content-Type");
    }
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }

    const path = new URL(request.url, "http://localhost").pathname;
    const match = /^\/api\/certificates\/([^/]+)(\/verify)?$/.exec(path);
    try {
      if (request.method === "POST" && path === "/api/certificates") {
        json(response, 201, await upload(await readPdf(request)));
      } else if (match && request.method === "GET" && !match[2]) {
        const bytes = await retrieve(match[1]);
        response.writeHead(200, {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'inline; filename="certificate.pdf"',
          "Content-Length": bytes.length,
          "X-Content-Type-Options": "nosniff",
        });
        response.end(bytes);
      } else if (match && request.method === "POST" && match[2]) {
        json(response, 200, await verify({ cid: match[1], ...await readPdf(request) }));
      } else {
        json(response, 404, { error: "Endpoint not found." });
      }
    } catch (error) {
      json(response, error instanceof CertificateError ? error.status : 500, {
        error: error instanceof CertificateError ? error.message : "Certificate request failed.",
      });
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.CERTIFICATE_PORT || 3001);
  createServer().listen(port, "127.0.0.1", () => {
    console.log(`Certificate API listening at http://127.0.0.1:${port}`);
  });
}

module.exports = { createServer, readPdf };
