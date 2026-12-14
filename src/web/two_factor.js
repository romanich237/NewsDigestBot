const crypto = require("crypto");
const hash = value => crypto.createHash("sha256").update(value).digest("hex");
class TwoFactor {
  constructor(config, now = Date.now) { this.config=config; this.now=now; this.pending=new Map(); }
  fingerprint() { return hash(JSON.stringify([this.config.web.password,this.config.web.telegram_2fa,this.config.telegram.bot_token,this.config.telegram.allowed_user_ids])); }
  clean() { for(const [key,v] of this.pending) if(v.until<=this.now()||v.fingerprint!==this.fingerprint()) this.pending.delete(key); }
  create() {
    this.clean();
    if(this.pending.size>=100) throw new Error("Слишком много запросов входа");
    const link=crypto.randomBytes(24).toString("base64url"), browser=crypto.randomBytes(32).toString("hex");
    const code=crypto.randomInt(100000,1000000).toString();
    this.pending.set(hash(link),{browser:hash(browser),code,until:this.now()+300000,fingerprint:this.fingerprint(),state:"pending"});
    return {link,browser,code};
  }
  inspect(link,id) {
    this.clean();
    if(!this.config.web.telegram_2fa||!this.config.telegram.allowed_user_ids.map(String).includes(String(id))) return null;
    const v=this.pending.get(hash(link));
    return v?.state==="pending"?v:null;
  }
  decide(link,id,approve) {
    const v=this.inspect(link,id);
    if(!v)return false;
    v.state=approve?"approved":"denied"; v.user=String(id); return true;
  }
  poll(browser) {
    this.clean();
    if(typeof browser!=="string"||! /^[a-f0-9]{64}$/.test(browser))return "expired";
    for(const [key,v] of this.pending)if(v.browser===hash(browser)){
      if(v.state!=="pending")this.pending.delete(key);
      return v.state;
    }
    return "expired";
  }
}
module.exports=TwoFactor;
