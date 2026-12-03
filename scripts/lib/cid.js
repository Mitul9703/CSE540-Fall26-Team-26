const Hash = require("ipfs-only-hash");

// The project's established offline import profile.
const CID_OPTIONS = { cidVersion: 1, rawLeaves: true };

async function computeCid(bytes) {
  return Hash.of(Buffer.from(bytes), CID_OPTIONS);
}

module.exports = { computeCid, CID_OPTIONS };
