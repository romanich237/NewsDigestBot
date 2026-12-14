const os = require("os");
const fs = require("fs");
function resources(root = process.cwd()) {
  const total = os.totalmem(), free = os.freemem();
  let disk = null;
  try { const s = fs.statfsSync(root); disk = { total: s.blocks*s.bsize, free: s.bavail*s.bsize }; } catch {}
  return { load: os.loadavg()[0]/Math.max(1,os.availableParallelism()), ram: {total,free}, disk };
}
function limit() {
  const r = resources();
  return r.load > .8 || r.ram.free < 256*1024*1024 ? 1 : 2;
}
const queue = [];
let active = 0;
function drain() {
  while (queue.length && active < limit()) {
    const {fn,resolve,reject} = queue.shift();
    active++;
    Promise.resolve().then(fn).then(resolve,reject).finally(()=>{active--;drain();});
  }
}
function limited(fn) {
  return new Promise((resolve,reject)=>{queue.push({fn,resolve,reject});drain();});
}
module.exports = {resources,limited};
