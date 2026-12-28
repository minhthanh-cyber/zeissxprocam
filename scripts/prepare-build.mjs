import fs from "fs";
import path from "path";

const v = JSON.parse(fs.readFileSync("version.json", "utf8"));
fs.copyFileSync("version.json", "web/version.json");

const uPath = "web/updater.js";
if (fs.existsSync(uPath)) {
  let u = fs.readFileSync(uPath, "utf8");
  u = u.replace(/const CURRENT_VERSION = ".*?";/, `const CURRENT_VERSION = "${v.version}";`);
  u = u.replace(/const CURRENT_VERSION_CODE = \d+;/, `const CURRENT_VERSION_CODE = ${Number(v.versionCode || 1)};`);
  fs.writeFileSync(uPath, u, "utf8");
}

const gPath = "android/app/build.gradle";
if (fs.existsSync(gPath)) {
  let g = fs.readFileSync(gPath, "utf8");
  g = g.replace(/versionCode\s+\d+/, `versionCode ${v.versionCode}`);
  g = g.replace(/versionName\s+".*?"/, `versionName "${v.version}"`);
  fs.writeFileSync(gPath, g, "utf8");
}

const mPath = "android/app/src/main/AndroidManifest.xml";
if (fs.existsSync(mPath)) {
  let m = fs.readFileSync(mPath, "utf8");
  const perms = [
    `<uses-permission android:name="android.permission.INTERNET" />`,
    `<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />`,
    `<uses-permission android:name="android.permission.CAMERA" />`,
    `<uses-permission android:name="android.permission.RECORD_AUDIO" />`,
    `<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />`,
    `<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />`,
    `<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />`,
    `<uses-feature android:name="android.hardware.camera" android:required="false" />`
  ];
  const missing = perms.filter((p) => !m.includes(p.split('"')[1]));
  if (missing.length > 0) {
    m = m.replace("<application", `${missing.join("\n    ")}\n    <application`);
  }
  if (!m.includes("android:screenOrientation")) {
    m = m.replace('android:name=".MainActivity"', 'android:name=".MainActivity" android:screenOrientation="sensorLandscape"');
  }
  fs.writeFileSync(mPath, m, "utf8");
}

const mainActPath = "android/app/src/main/java/com/thanhwind/zeissxprocam/MainActivity.java";
if (fs.existsSync(path.dirname(mainActPath))) {
  const javaCode = `package com.thanhwind.zeissxprocam;

import android.Manifest;
import android.app.ActivityManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.util.SizeF;
import android.view.KeyEvent;
import android.view.WindowManager;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.URL;
import java.util.Collections;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
  public long getApkVersionCode() {
    try {
      PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) return pi.getLongVersionCode();
      return pi.versionCode;
    } catch (Exception e) {
      return 0L;
    }
  }

  @Override
  public void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    // #4: Khoa tan so quet 60Hz on dinh nhiet do & 60FPS
    try {
      WindowManager.LayoutParams lp = getWindow().getAttributes();
      lp.preferredRefreshRate = 60.0f;
      getWindow().setAttributes(lp);
    } catch (Exception ignored) {}

    if (this.bridge != null && this.bridge.getWebView() != null) {
      this.bridge.getWebView().addJavascriptInterface(new ZeissNativeBridge(this), "ZeissNative");

      // #6: Tu dong duyet quyen WebView neu thiet bi da cap quyen 1 lan
      this.bridge.getWebView().setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
        @Override
        public void onPermissionRequest(final PermissionRequest request) {
          try {
            String[] res = request.getResources();
            boolean needsCam = false;
            boolean needsMic = false;
            for (String r : res) {
              if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) needsCam = true;
              if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) needsMic = true;
            }
            boolean camOk = !needsCam || ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
            boolean micOk = !needsMic || ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
            if (camOk && micOk) {
              request.grant(res);
              return;
            }
          } catch (Exception ignored) {}
          super.onPermissionRequest(request);
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
          try {
            boolean locOk = ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
              || ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
            if (locOk) {
              callback.invoke(origin, true, true);
              return;
            }
          } catch (Exception ignored) {}
          super.onGeolocationPermissionsShowPrompt(origin, callback);
        }
      });
    }

    try {
      SharedPreferences prefs = getSharedPreferences("zeiss_ota", MODE_PRIVATE);
      long otaCode = prefs.getLong("ota_version_code", 0L);
      long apkCode = getApkVersionCode();
      File otaDir = new File(getFilesDir(), "ota_web");
      File otaIndex = new File(otaDir, "index.html");
      if (otaCode >= apkCode && otaIndex.exists() && this.bridge != null) {
        this.bridge.setServerBasePath(otaDir.getAbsolutePath());
      }
    } catch (Exception ignored) {}
  }

    @Override
  public boolean onKeyDown(int keyCode, KeyEvent event) {
    if (keyCode == KeyEvent.KEYCODE_CAMERA || keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) {
      if (this.bridge != null && this.bridge.getWebView() != null) {
        this.bridge.getWebView().evaluateJavascript(
          "window.dispatchEvent(new CustomEvent('zeiss:hardwareshutter',{detail:{code:" + keyCode + "}}));",
          null
        );
      }
      return true;
    }
    return super.onKeyDown(keyCode, event);
  }

  public static class ZeissNativeBridge {
    private final MainActivity activity;
    private final Context context;

    ZeissNativeBridge(MainActivity activity) {
      this.activity = activity;
      this.context = activity.getApplicationContext();
    }

    private String getLocalIpAddress() {
      try {
        List<NetworkInterface> ifaces = Collections.list(NetworkInterface.getNetworkInterfaces());
        for (NetworkInterface nif : ifaces) {
          if (!nif.isUp() || nif.isLoopback()) continue;
          for (InetAddress addr : Collections.list(nif.getInetAddresses())) {
            if (!addr.isLoopbackAddress() && addr instanceof Inet4Address) {
              String host = addr.getHostAddress();
              if (host != null && !host.isEmpty()) return host;
            }
          }
        }
      } catch (Exception ignored) {}
      return "";
    }

    private int getTotalRamGb() {
      try {
        ActivityManager am = (ActivityManager) context.getSystemService(Context.ACTIVITY_SERVICE);
        if (am != null) {
          ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
          am.getMemoryInfo(mi);
          return (int) Math.max(1, Math.round(mi.totalMem / (1024.0 * 1024.0 * 1024.0)));
        }
      } catch (Exception ignored) {}
      return 8;
    }

    @JavascriptInterface
    public boolean supportsOta() {
      return true;
    }

    @JavascriptInterface
    public String getOtaVersion() {
      SharedPreferences prefs = context.getSharedPreferences("zeiss_ota", Context.MODE_PRIVATE);
      long otaCode = prefs.getLong("ota_version_code", 0L);
      if (otaCode >= activity.getApkVersionCode()) return prefs.getString("ota_version", "");
      return "";
    }

    @JavascriptInterface
    public int getThermalStatus() {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
          if (pm != null) return pm.getCurrentThermalStatus();
        }
      } catch (Exception ignored) {}
      return 0;
    }

    @JavascriptInterface
    public String getDeviceInfo() {
      try {
        JSONObject obj = new JSONObject();
        obj.put("manufacturer", Build.MANUFACTURER);
        obj.put("brand", Build.BRAND);
        obj.put("model", Build.MODEL);
        obj.put("device", Build.DEVICE);
        obj.put("sdk", Build.VERSION.SDK_INT);
        obj.put("ramGb", getTotalRamGb());
        obj.put("soc", Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? Build.SOC_MODEL : Build.HARDWARE);
        obj.put("thermalStatus", getThermalStatus());
        obj.put("refreshRate", 60);
        return obj.toString();
      } catch (Exception e) {
        return "{}";
      }
    }

    // #2 & #5: Doc dung thong so quang hoc tung mat camera vat ly qua Camera2 API
    @JavascriptInterface
    public String getPhysicalLenses() {
      JSONArray arr = new JSONArray();
      try {
        CameraManager cm = (CameraManager) context.getSystemService(Context.CAMERA_SERVICE);
        if (cm == null) return "[]";
        for (String id : cm.getCameraIdList()) {
          CameraCharacteristics cc = cm.getCameraCharacteristics(id);
          Integer facingObj = cc.get(CameraCharacteristics.LENS_FACING);
          int facing = facingObj != null ? facingObj : CameraCharacteristics.LENS_FACING_BACK;
          float[] focals = cc.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
          SizeF sensor = cc.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
          float[] apertures = cc.get(CameraCharacteristics.LENS_INFO_AVAILABLE_APERTURES);
          float focal = (focals != null && focals.length > 0) ? focals[0] : 0f;
          float eq35 = (focal > 0f && sensor != null && sensor.getWidth() > 0f) ? (36.0f * focal / sensor.getWidth()) : 0f;
          String role = "front";
          if (facing == CameraCharacteristics.LENS_FACING_BACK) {
            if (eq35 > 0f && eq35 < 20.0f) role = "ultrawide";
            else if (eq35 >= 35.0f) role = "tele";
            else role = "wide";
          }
          JSONObject item = new JSONObject();
          item.put("id", id);
          item.put("facing", facing == CameraCharacteristics.LENS_FACING_FRONT ? "front" : "back");
          item.put("focalMm", Math.round(focal * 100.0) / 100.0);
          item.put("eq35Mm", Math.round(eq35 * 10.0) / 10.0);
          item.put("aperture", (apertures != null && apertures.length > 0) ? apertures[0] : 0f);
          android.util.Size pixelArr = cc.get(CameraCharacteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE);
          int sensorW = 0, sensorH = 0;
          double sensorMp = 0.0;
          if (pixelArr != null) {
            sensorW = pixelArr.getWidth();
            sensorH = pixelArr.getHeight();
            sensorMp = Math.round(((double) sensorW * (double) sensorH) / 100000.0) / 10.0;
          }
          int maxJpegW = sensorW, maxJpegH = sensorH;
          double jpegMp = sensorMp;
          android.hardware.camera2.params.StreamConfigurationMap scMap = cc.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
          if (scMap != null) {
            android.util.Size[] jSizes = scMap.getOutputSizes(android.graphics.ImageFormat.JPEG);
            if (jSizes != null) {
              long bestArea = 0L;
              for (android.util.Size s : jSizes) {
                long area = (long) s.getWidth() * (long) s.getHeight();
                if (area > bestArea) {
                  bestArea = area;
                  maxJpegW = s.getWidth();
                  maxJpegH = s.getHeight();
                }
              }
              if (bestArea > 0L) jpegMp = Math.round(bestArea / 100000.0) / 10.0;
            }
          }
          double maxMp = Math.max(sensorMp, jpegMp);
          item.put("sensorW", sensorW);
          item.put("sensorH", sensorH);
          item.put("sensorMp", sensorMp);
          item.put("maxJpegW", maxJpegW);
          item.put("maxJpegH", maxJpegH);
          item.put("jpegMp", jpegMp);
          item.put("maxMp", maxMp);
          item.put("role", role);
          arr.put(item);
        }
      } catch (Exception ignored) {}
      return arr.toString();
    }

    // #6: Tu nhan dien IP + Ma model + Trang thai cap quyen/cap nhat
    @JavascriptInterface
    public String getDeviceTrustState() {
      try {
        SharedPreferences sp = context.getSharedPreferences("zeiss_device_trust", Context.MODE_PRIVATE);
        String androidId = Settings.Secure.getString(context.getContentResolver(), Settings.Secure.ANDROID_ID);
        if (androidId == null) androidId = "";
        String modelCode = (Build.MANUFACTURER + " " + Build.MODEL).trim();
        String localIp = getLocalIpAddress();
        boolean camOk = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
        boolean locOk = ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
          || ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;

        boolean savedPerm = sp.getBoolean("permissions_granted", false) || camOk;
        if (camOk && !sp.getBoolean("permissions_granted", false)) {
          sp.edit()
            .putBoolean("permissions_granted", true)
            .putString("device_id", androidId)
            .putString("model_code", modelCode)
            .putString("local_ip", localIp)
            .apply();
        }

        JSONObject obj = new JSONObject();
        obj.put("deviceId", androidId);
        obj.put("modelCode", modelCode);
        obj.put("localIp", localIp);
        obj.put("publicIp", sp.getString("public_ip", ""));
        obj.put("trustedModel", sp.getString("model_code", modelCode));
        obj.put("permissionsGranted", savedPerm);
        obj.put("cameraGranted", camOk);
        obj.put("locationGranted", locOk);
        obj.put("acceptedVersion", sp.getString("accepted_version", ""));
        obj.put("acceptedVersionCode", sp.getLong("accepted_version_code", activity.getApkVersionCode()));
        obj.put("apkVersionCode", activity.getApkVersionCode());
        return obj.toString();
      } catch (Exception e) {
        return "{}";
      }
    }

    @JavascriptInterface
    public void saveDeviceTrustState(String jsonStr) {
      try {
        JSONObject in = new JSONObject(jsonStr);
        SharedPreferences sp = context.getSharedPreferences("zeiss_device_trust", Context.MODE_PRIVATE);
        SharedPreferences.Editor ed = sp.edit();
        if (in.has("publicIp")) ed.putString("public_ip", in.optString("publicIp", ""));
        if (in.has("localIp")) ed.putString("local_ip", in.optString("localIp", getLocalIpAddress()));
        if (in.has("modelCode")) ed.putString("model_code", in.optString("modelCode", (Build.MANUFACTURER + " " + Build.MODEL).trim()));
        if (in.has("permissionsGranted")) ed.putBoolean("permissions_granted", in.optBoolean("permissionsGranted", false));
        if (in.has("acceptedVersion")) ed.putString("accepted_version", in.optString("acceptedVersion", ""));
        if (in.has("acceptedVersionCode")) ed.putLong("accepted_version_code", in.optLong("acceptedVersionCode", 0L));
        ed.putLong("updated_at", System.currentTimeMillis());
        ed.apply();
      } catch (Exception ignored) {}
    }

    private void deleteRecursive(File f) {
      if (f == null || !f.exists()) return;
      if (f.isDirectory()) {
        File[] children = f.listFiles();
        if (children != null) {
          for (File c : children) deleteRecursive(c);
        }
      }
      f.delete();
    }

    private void notifyJs(final String msg) {
      activity.runOnUiThread(new Runnable() {
        @Override
        public void run() {
          try {
            if (activity.getBridge() != null && activity.getBridge().getWebView() != null) {
              String safe = msg.replace("'", "");
              activity.getBridge().getWebView().evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('zeiss:otaresult',{detail:'" + safe + "'}));",
                null
              );
            }
          } catch (Exception ignored) {}
        }
      });
    }

    @JavascriptInterface
    public void applyOtaUpdate(final String zipUrl, final String newVersion, final int newVersionCode) {
      new Thread(new Runnable() {
        @Override
        public void run() {
          try {
            File staging = new File(activity.getFilesDir(), "ota_staging");
            deleteRecursive(staging);
            staging.mkdirs();
            URL url = new URL(zipUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("Cache-Control", "no-cache");
            if (conn.getResponseCode() != 200) {
              notifyJs("ERR:HTTP_" + conn.getResponseCode());
              return;
            }
            String canonicalStaging = staging.getCanonicalPath() + File.separator;
            try (InputStream is = new BufferedInputStream(conn.getInputStream()); ZipInputStream zis = new ZipInputStream(is)) {
              ZipEntry entry;
              byte[] buf = new byte[8192];
              while ((entry = zis.getNextEntry()) != null) {
                File outFile = new File(staging, entry.getName());
                if (!outFile.getCanonicalPath().startsWith(canonicalStaging)) continue;
                if (entry.isDirectory()) {
                  outFile.mkdirs();
                } else {
                  File parent = outFile.getParentFile();
                  if (parent != null && !parent.exists()) parent.mkdirs();
                  try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    int len;
                    while ((len = zis.read(buf)) > 0) fos.write(buf, 0, len);
                  }
                }
                zis.closeEntry();
              }
            }
            conn.disconnect();
            if (!new File(staging, "index.html").exists()) {
              deleteRecursive(staging);
              notifyJs("ERR:NO_INDEX");
              return;
            }
            final File otaDir = new File(activity.getFilesDir(), "ota_web");
            deleteRecursive(otaDir);
            if (!staging.renameTo(otaDir)) {
              notifyJs("ERR:SWAP_FAILED");
              return;
            }
            SharedPreferences prefs = context.getSharedPreferences("zeiss_ota", Context.MODE_PRIVATE);
            prefs.edit().putString("ota_version", newVersion).putLong("ota_version_code", newVersionCode).apply();
            SharedPreferences trust = context.getSharedPreferences("zeiss_device_trust", Context.MODE_PRIVATE);
            trust.edit()
              .putString("accepted_version", newVersion)
              .putLong("accepted_version_code", newVersionCode)
              .putString("model_code", (Build.MANUFACTURER + " " + Build.MODEL).trim())
              .putString("local_ip", getLocalIpAddress())
              .apply();
            activity.runOnUiThread(new Runnable() {
              @Override
              public void run() {
                try {
                  if (activity.getBridge() != null) {
                    if (activity.getBridge().getWebView() != null) activity.getBridge().getWebView().clearCache(true);
                    activity.getBridge().setServerBasePath(otaDir.getAbsolutePath());
                  }
                } catch (Exception e) {
                  notifyJs("ERR:" + e.getMessage());
                }
              }
            });
          } catch (Exception e) {
            notifyJs("ERR:" + e.getMessage());
          }
        }
      }).start();
    }

    @JavascriptInterface
    public String saveToGallery(String base64Image, String fileName) {
      try {
        String clean = base64Image;
        int comma = clean.indexOf(",");
        if (comma >= 0) clean = clean.substring(comma + 1);
        byte[] bytes = Base64.decode(clean, Base64.DEFAULT);
        String safeName = (fileName == null || fileName.trim().isEmpty())
          ? ("ZeissPro_" + System.currentTimeMillis() + ".jpg")
          : fileName.replaceAll("[^a-zA-Z0-9._-]", "_");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          ContentResolver resolver = context.getContentResolver();
          ContentValues values = new ContentValues();
          values.put(MediaStore.MediaColumns.DISPLAY_NAME, safeName);
          values.put(MediaStore.MediaColumns.MIME_TYPE, "image/jpeg");
          values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DCIM + "/Zeiss Pro");
          values.put(MediaStore.MediaColumns.IS_PENDING, 1);
          Uri uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
          if (uri == null) return "ERR:INSERT_FAILED";
          try (OutputStream out = resolver.openOutputStream(uri)) {
            if (out == null) return "ERR:STREAM_NULL";
            out.write(bytes);
            out.flush();
          }
          values.clear();
          values.put(MediaStore.MediaColumns.IS_PENDING, 0);
          resolver.update(uri, values, null, null);
          return "OK:" + safeName;
        } else {
          File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DCIM), "Zeiss Pro");
          if (!dir.exists()) dir.mkdirs();
          File outFile = new File(dir, safeName);
          try (FileOutputStream fos = new FileOutputStream(outFile)) {
            fos.write(bytes);
            fos.flush();
          }
          MediaScannerConnection.scanFile(context, new String[]{outFile.getAbsolutePath()}, new String[]{"image/jpeg"}, null);
          return "OK:" + safeName;
        }
      } catch (Exception e) {
        return "ERR:" + e.getMessage();
      }
    }
  }
}
`;
  fs.writeFileSync(mainActPath, javaCode, "utf8");
}

if (process.env.GITHUB_ENV) {
  const notes = (v.changelog || []).map((x) => "- " + x).join("\n");
  fs.appendFileSync(process.env.GITHUB_ENV, `APP_VERSION=${v.version}\nAPP_NOTES<<EOF\n${notes}\nEOF\n`);
}