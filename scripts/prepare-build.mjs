import fs from "fs";
const v = JSON.parse(fs.readFileSync("version.json", "utf8"));
const uPath = "web/updater.js";
if (fs.existsSync(uPath)) {
  const u = fs.readFileSync(uPath, "utf8").replace(/const CURRENT_VERSION = ".*?";/, "const CURRENT_VERSION = \"" + v.version + "\";");
  fs.writeFileSync(uPath, u, "utf8");
}
const gPath = "android/app/build.gradle";
if (fs.existsSync(gPath)) {
  let g = fs.readFileSync(gPath, "utf8");
  g = g.replace(/versionCode\s+\d+/, "versionCode " + v.versionCode);
  g = g.replace(/versionName\s+".*?"/, "versionName \"" + v.version + "\"");
  fs.writeFileSync(gPath, g, "utf8");
}
const mPath = "android/app/src/main/AndroidManifest.xml";
if (fs.existsSync(mPath)) {
  let m = fs.readFileSync(mPath, "utf8");
  if (!m.includes("android.permission.CAMERA")) {
    m = m.replace("<application", "<uses-permission android:name=\"android.permission.CAMERA\" />\n    <uses-permission android:name=\"android.permission.RECORD_AUDIO\" />\n    <uses-feature android:name=\"android.hardware.camera\" android:required=\"false\" />\n    <application");
    fs.writeFileSync(mPath, m, "utf8");
  }
}
if (process.env.GITHUB_ENV) {
  const notes = (v.changelog || []).map(function (x) { return "- " + x; }).join("\n");
  fs.appendFileSync(process.env.GITHUB_ENV, "APP_VERSION=" + v.version + "\nAPP_NOTES<<EOF\n" + notes + "\nEOF\n");
}
