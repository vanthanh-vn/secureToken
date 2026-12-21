const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { startLocalNode } = require("./local-node");

test("restart and cold backup restore preserve the wallet, receipt and signing authority", async t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "securetoken-test-"));
  const original = path.join(tmp, "original");
  const restored = path.join(tmp, "restored");
  const exportFile = path.join(tmp, "frontend.json");
  let node;
  t.after(async () => {
    if (node) await node.close();
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 4 });
  });
  node = await startLocalNode(original, 0, exportFile);
  const address = (await node.provider.getSigner(4)).address;
  const authority = await node.token.otpAuthority();
  const contract = node.token.target;
  const mint = await node.token.connect(node.signer).mint(address, 123n);
  await mint.wait();
  await node.close();
  node = null;
  fs.cpSync(original, restored, { recursive: true });
  for (const dir of [original, restored]) {
    node = await startLocalNode(dir, 0, exportFile);
    assert.equal(node.token.target, contract);
    assert.equal(await node.token.otpAuthority(), authority);
    assert.equal(await node.token.balanceOf(address), 123n);
    assert.equal((await node.provider.getTransactionReceipt(mint.hash)).status, 1);
    assert.equal((await node.provider.getSigner(4)).address, address);
    assert.equal(await node.provider.getTransactionCount(node.signer.address), 2);
    await node.close();
    node = null;
  }
});
