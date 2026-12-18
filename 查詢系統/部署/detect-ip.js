// 寫 docker.env：這台電腦在公司內網的 IPv4（容器裡看不到，給「複製連結」用）
const os = require("os");
const fs = require("fs");
const path = require("path");
const ips = [];
for (const [name, list] of Object.entries(os.networkInterfaces())) {
  if (/vEthernet|WSL|Docker|Loopback|VirtualBox|VMware/i.test(name)) continue;
  for (const n of list || []) {
    if (n.family === "IPv4" && !n.internal && !n.address.startsWith("169.254.")) ips.push(n.address);
  }
}
ips.sort((a, b) => (a.startsWith("192.168.") ? 0 : a.startsWith("10.") ? 1 : 2) - (b.startsWith("192.168.") ? 0 : b.startsWith("10.") ? 1 : 2));
fs.writeFileSync(path.join(__dirname, "docker.env"), `HOST_LAN_IPS=${ips.join(",")}\n`);
console.log(ips.length ? ips.map((ip) => `  公司內網：http://${ip}:8603/medication`).join("\n") : "  （找不到內網 IP）");
