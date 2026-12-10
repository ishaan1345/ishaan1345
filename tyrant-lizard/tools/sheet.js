// usage: node tools/sheet.js /abs/out.png /abs/img1.png /abs/img2.png ...   (contact sheet; every image scaled to 560 px tall)
const { chromium } = require('playwright'), fs = require('fs');
(async () => { const [, , out, ...imgs] = process.argv; const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1560, height: 600 } });
  const html = '<body style="margin:0;background:#222;display:flex;flex-wrap:wrap;gap:3px;align-items:flex-start">' + imgs.map(i => `<img src="data:image/png;base64,${fs.readFileSync(i).toString('base64')}" style="height:560px">`).join('') + '</body>';
  await p.setContent(html, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(500); await p.screenshot({ path: out, fullPage: true }); await b.close(); console.log(out); })();
