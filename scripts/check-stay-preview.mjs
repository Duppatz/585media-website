// Run after npm run build. Provide the local Playwright Core module and Chrome
// executable via QA_PLAYWRIGHT_PATH and QA_CHROME_PATH. Reject all remote I/O.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { chromium } = await import(process.env.QA_PLAYWRIGHT_PATH
  ? pathToFileURL(process.env.QA_PLAYWRIGHT_PATH).href : "playwright-core");
const pageHTML = await readFile(new URL("../dist/oda-stay-official.html", import.meta.url), "utf8");
const browser = await chromium.launch({executablePath: process.env.QA_CHROME_PATH || undefined});
try {
  for (const width of [320,390,820,1024,1366]) {
    const page = await browser.newPage({
      viewport: {width, height:820}, isMobile:width<500,
      reducedMotion:width===320?"reduce":"no-preference"
    });
    page.setDefaultTimeout(4000);
    const exceptions=[];
    page.on("pageerror",e=>exceptions.push(e.name));
    await page.route("**/*",r=>r.abort());
    await page.setContent(pageHTML);
    await page.addScriptTag({path:new URL("../dist/oda-stay-art.js", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,"$1")});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    // Public discovery must never request business data, even through search.
    const privateIO=[];
    page.on("request",req=>{if(["xhr","fetch"].includes(req.resourceType()))privateIO.push(req.method())});
    assert.equal(await page.locator(".tile").count(),11);
    await page.locator(width<=860?"#dock [data-go=menu]":".shortcuts [data-go=menu]").click();
    assert.ok(await page.locator("#sideNav").isVisible());
    await page.locator(width<=860?"#dock [data-go=menu]":".shortcuts [data-go=menu]").click();
    await page.locator(".cat").last().click();
    await page.keyboard.press("Control+k");
    await page.locator("#query").fill("nomatch");
    assert.equal(await page.locator("#results button").count(),0);
    await page.locator("#query").fill("vyumba");
    await page.locator("#query").press("Enter");
    assert.equal(await page.locator("#featureName").innerText(),"Rooms");
    await page.locator("#advance").click();
    assert.match(await page.locator("#progressText").innerText(),/2 \/ 3/);
    await page.locator("#startAuth").click();
    await page.locator("#pin").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#auth").waitFor({state:"hidden"});
    if(width===390||width===1366){
      for(const tile of await page.locator(".tile").all()){
        await tile.click();
        assert.equal(await page.locator("#featureName").innerText(),await tile.innerText());
        await page.waitForFunction(()=>document.querySelector("#sample canvas")?.width>300);
        await page.locator("#walk [data-close]").click();
      }
    }
    await page.locator("#quickWA").click();
    assert.equal(await page.locator("#submit").innerText(),"Send code");
    await page.keyboard.press("Escape");
    await page.locator("#auth").waitFor({state:"hidden"});
    assert.deepEqual(privateIO,[]);
    assert.equal(await page.locator(".bell").isVisible(),false);
    await page.locator("#services summary").click();
    await page.waitForFunction(()=>document.querySelector(".bell canvas")?.width>300);
    await page.locator(".bell").click();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);;
    assert.equal(await page.locator(".deskTopics [aria-pressed=true]").innerText(),"Guests");
    const topics=page.locator(".deskTopics button");
    for(let i=0;i<4;i++) {
      await topics.nth(i).click();
      assert.equal(await page.locator("#deskDetail").innerText(),await page.locator("#services .svc p").nth(i).textContent());
      assert.equal(await topics.nth(i).getAttribute("aria-pressed"),"true");
    }
    await page.locator(".acts [data-auth=login]").click();
    await page.locator("#pin").waitFor();
    await page.locator("#switchAuth").click();
    assert.equal(await page.locator("#authTitle").innerText(),"Create an account");
    await page.keyboard.press("Escape");
    await page.locator("#auth").waitFor({state:"hidden"});
    assert.deepEqual(exceptions,[]);
    console.log("PASS ODA Stay website",width);
    await page.close();
  }
} finally {
  await browser.close();
}
