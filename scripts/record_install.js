const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { managed } = require("../src/updater");
const { writeJson } = require("../src/services/auto_updater");
function recordInstall(root, revision, manifest) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("Некорректный коммит установки");
  const files = fs.readFileSync(manifest, "utf8").split("\0").filter(managed);
  const hashes = {};
  for (const file of files) {
    const target = path.join(root, file);
    if (!fs.lstatSync(target).isFile()) throw new Error("Не удалось проверить файл: " + file);
    hashes[file] = crypto.createHash("sha256").update(fs.readFileSync(target)).digest("hex");
  }
  const dir = path.join(root, ".updates");
  writeJson(path.join(dir, "installed.json"), {
    revision, version: JSON.parse(fs.readFileSync(path.join(root,"package.json"),"utf8")).version,
    installedAt: new Date().toISOString(), needsRestart: false, files, hashes
  });
  for (const file of ["control.json", "drained.json", "status.json"]) fs.rmSync(path.join(dir,file),{force:true});
  console.log("Установленный коммит: " + revision.slice(0,8));
}
if (require.main === module) recordInstall(...process.argv.slice(2));
module.exports = { recordInstall };
