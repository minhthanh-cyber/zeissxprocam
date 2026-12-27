import fs from "fs";
import path from "path";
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
    m = m.replace("<application", "<uses-permission android:name=\"android.permission.CAMERA\" />\n    <uses-permission android:name=\"android.permission.RECORD_AUDIO\" />\n    <uses-permission android:name=\"android.permission.WRITE_EXTERNAL_STORAGE\" android:maxSdkVersion=\"28\" />\n    <uses-feature android:name=\"android.hardware.camera\" android:required=\"false\" />\n    <application");
  }
  if (!m.includes("android:screenOrientation")) {
    m = m.replace("android:name=\".MainActivity\"", "android:name=\".MainActivity\" android:screenOrientation=\"portrait\"");
  }
  fs.writeFileSync(mPath, m, "utf8");
}
const mainActPath = "android/app/src/main/java/com/thanhwind/zeissxprocam/MainActivity.java";
if (fs.existsSync(path.dirname(mainActPath))) {
  const javaCode = [
    "package com.thanhwind.zeissxprocam;",
    "import android.content.ContentResolver;",
    "import android.content.ContentValues;",
    "import android.content.Context;",
    "import android.media.MediaScannerConnection;",
    "import android.net.Uri;",
    "import android.os.Build;",
    "import android.os.Bundle;",
    "import android.os.Environment;",
    "import android.provider.MediaStore;",
    "import android.util.Base64;",
    "import android.webkit.JavascriptInterface;",
    "import com.getcapacitor.BridgeActivity;",
    "import java.io.File;",
    "import java.io.FileOutputStream;",
    "import java.io.OutputStream;",
    "import org.json.JSONObject;",
    "public class MainActivity extends BridgeActivity {",
    "  @Override",
    "  public void onCreate(Bundle savedInstanceState) {",
    "    super.onCreate(savedInstanceState);",
    "    if (this.bridge != null && this.bridge.getWebView() != null) {",
    "      this.bridge.getWebView().addJavascriptInterface(new ZeissNativeBridge(this), \"ZeissNative\");",
    "    }",
    "  }",
    "  public static class ZeissNativeBridge {",
    "    private final Context context;",
    "    ZeissNativeBridge(Context context) { this.context = context.getApplicationContext(); }",
    "    @JavascriptInterface",
    "    public String getDeviceInfo() {",
    "      try {",
    "        JSONObject obj = new JSONObject();",
    "        obj.put(\"manufacturer\", Build.MANUFACTURER);",
    "        obj.put(\"brand\", Build.BRAND);",
    "        obj.put(\"model\", Build.MODEL);",
    "        obj.put(\"device\", Build.DEVICE);",
    "        obj.put(\"sdk\", Build.VERSION.SDK_INT);",
    "        return obj.toString();",
    "      } catch (Exception e) { return \"{}\"; }",
    "    }",
    "    @JavascriptInterface",
    "    public String saveToGallery(String base64Image, String fileName) {",
    "      try {",
    "        String clean = base64Image;",
    "        int comma = clean.indexOf(\",\");",
    "        if (comma >= 0) clean = clean.substring(comma + 1);",
    "        byte[] bytes = Base64.decode(clean, Base64.DEFAULT);",
    "        String safeName = (fileName == null || fileName.trim().isEmpty()) ? (\"ZeissPro_\" + System.currentTimeMillis() + \".jpg\") : fileName.replaceAll(\"[^a-zA-Z0-9._-]\", \"_\");",
    "        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {",
    "          ContentResolver resolver = context.getContentResolver();",
    "          ContentValues values = new ContentValues();",
    "          values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);",
    "          values.put(MediaStore.MediaColumns.MIME_TYPE, \"image/jpeg\");",
    "          values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DCIM + \"/Zeiss Pro\");",
    "          values.put(MediaStore.MediaColumns.IS_PENDING, 1);",
    "          Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);",
    "          if (uri == null) return \"ERR:INSERT_FAILED\";",
    "          try (OutputStream out = resolver.openOutputStream(uri)) {",
    "            if (out == null) return \"ERR:STREAM_NULL\";",
    "            out.write(bytes);",
    "            out.flush();",
    "          }",
    "          values.clear();",
    "          values.put(MediaStore.MediaColumns.IS_PENDING, 0);",
    "          resolver.update(uri, values, null, null);",
    "          return \"OK:\" + safeName;",
    "        } else {",
    "          File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DCIM), \"Zeiss Pro\");",
    "          if (!dir.exists()) dir.mkdirs();",
    "          File outFile = new File(dir, safeName);",
    "          try (FileOutputStream fos = new FileOutputStream(outFile)) {",
    "            fos.write(bytes);",
    "            fos.flush();",
    "          }",
    "          MediaScannerConnection.scanFile(context, new String[]{outFile.getAbsolutePath()}, new String[]{\"image/jpeg\"}, null);",
    "          return \"OK:\" + safeName;",
    "        }",
    "      } catch (Exception e) { return \"ERR:\" + e.getMessage(); }",
    "    }",
    "  }",
    "}"
  ].join("\n");
  fs.writeFileSync(mainActPath, javaCode, "utf8");
}
if (process.env.GITHUB_ENV) {
  const notes = (v.changelog || []).map(function (x) { return "- " + x; }).join("\n");
  fs.appendFileSync(process.env.GITHUB_ENV, "APP_VERSION=" + v.version + "\nAPP_NOTES<<EOF\n" + notes + "\nEOF\n");
}
