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
    m = m.replace('android:name=".MainActivity"', 'android:name=".MainActivity" android:screenOrientation="sensor"');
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
    // === ZEISS_V131_JAVA_START ===
    private volatile boolean zeissApkDownloading = false;

    private void postJs(final String js) {
      activity.runOnUiThread(new Runnable() {
        @Override
        public void run() {
          try {
            if (activity.getBridge() != null && activity.getBridge().getWebView() != null) {
              activity.getBridge().getWebView().evaluateJavascript(js, null);
            }
          } catch (Throwable ignored) {}
        }
      });
    }

    private void emitApkProgress(final int pct, final String msg) {
      String quoted = org.json.JSONObject.quote(msg == null ? "" : msg);
      postJs("window.__zeissApkProgress && window.__zeissApkProgress(" + pct + ", " + quoted + ");");
    }

    @JavascriptInterface
    public void triggerShutterHaptic(int ms) {
      try {
        int dur = Math.max(6, Math.min(60, ms));
        android.os.Vibrator vib = (android.os.Vibrator) activity.getSystemService(android.content.Context.VIBRATOR_SERVICE);
        if (vib == null || !vib.hasVibrator()) return;
        if (android.os.Build.VERSION.SDK_INT >= 26) {
          vib.vibrate(android.os.VibrationEffect.createOneShot(dur, android.os.VibrationEffect.DEFAULT_AMPLITUDE));
        } else {
          vib.vibrate(dur);
        }
      } catch (Throwable ignored) {}
    }

    @JavascriptInterface
    public void setStabilizationMode(String mode) {
      try {
        android.content.SharedPreferences sp = activity.getSharedPreferences("zeiss_prefs", android.content.Context.MODE_PRIVATE);
        sp.edit().putString("stab_mode", mode == null ? "hybrid" : mode).apply();
      } catch (Throwable ignored) {}
    }

    @JavascriptInterface
    public String getPhysicalLensesV2() {
      org.json.JSONArray arr = new org.json.JSONArray();
      try {
        android.hardware.camera2.CameraManager cm = (android.hardware.camera2.CameraManager) activity.getSystemService(android.content.Context.CAMERA_SERVICE);
        if (cm == null) return "[]";
        java.util.LinkedHashSet<String> allIds = new java.util.LinkedHashSet<String>();
        for (String id : cm.getCameraIdList()) {
          allIds.add(id);
          try {
            android.hardware.camera2.CameraCharacteristics cc = cm.getCameraCharacteristics(id);
            if (android.os.Build.VERSION.SDK_INT >= 28) {
              java.util.Set<String> phys = cc.getPhysicalCameraIds();
              if (phys != null) allIds.addAll(phys);
            }
          } catch (Throwable ignored) {}
        }
        for (String id : allIds) {
          try {
            android.hardware.camera2.CameraCharacteristics cc = cm.getCameraCharacteristics(id);
            Integer facing = cc.get(android.hardware.camera2.CameraCharacteristics.LENS_FACING);
            if (facing == null || facing != android.hardware.camera2.CameraCharacteristics.LENS_FACING_BACK) continue;

            float[] focals = cc.get(android.hardware.camera2.CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS);
            float[] apertures = cc.get(android.hardware.camera2.CameraCharacteristics.LENS_INFO_AVAILABLE_APERTURES);
            android.util.SizeF sensor = cc.get(android.hardware.camera2.CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE);
            android.util.Size px = cc.get(android.hardware.camera2.CameraCharacteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE);
            int[] oisModes = cc.get(android.hardware.camera2.CameraCharacteristics.LENS_INFO_AVAILABLE_OPTICAL_STABILIZATION);
            int[] eisModes = cc.get(android.hardware.camera2.CameraCharacteristics.CONTROL_AVAILABLE_VIDEO_STABILIZATION_MODES);

            double focal = (focals != null && focals.length > 0) ? focals[0] : 0.0;
            double eq35 = 0.0;
            if (focal > 0.0 && sensor != null && sensor.getWidth() > 0 && sensor.getHeight() > 0) {
              double diag = Math.hypot(sensor.getWidth(), sensor.getHeight());
              if (diag > 0.0) eq35 = Math.round((43.2666 * focal / diag) * 10.0) / 10.0;
            }
            double mp = (px != null) ? Math.round(((px.getWidth() * (double) px.getHeight()) / 1000000.0) * 10.0) / 10.0 : 0.0;
            boolean ois = false;
            if (oisModes != null) { for (int m : oisModes) { if (m == 1) ois = true; } }
            boolean eis = false;
            boolean previewStab = false;
            if (eisModes != null) {
              for (int m : eisModes) {
                if (m == 1) eis = true;
                if (m == 2) { eis = true; previewStab = true; }
              }
            }

            org.json.JSONObject item = new org.json.JSONObject();
            item.put("id", id);
            item.put("focalMm", focal);
            item.put("eq35Mm", eq35);
            item.put("aperture", (apertures != null && apertures.length > 0) ? apertures[0] : 0.0);
            item.put("mp", mp);
            item.put("ois", ois);
            item.put("eis", eis);
            item.put("previewStab", previewStab);
            arr.put(item);
          } catch (Throwable ignored) {}
        }
      } catch (Throwable ignored) {}
      return arr.toString();
    }

    @JavascriptInterface
    public void openInSystemGallery(final String uriStr, final String mimeType) {
      activity.runOnUiThread(new Runnable() {
        @Override
        public void run() {
          try {
            String safeMime = (mimeType != null && mimeType.length() > 0) ? mimeType : "image/jpeg";
            android.net.Uri targetUri = null;
            if (uriStr != null && uriStr.startsWith("content://")) {
              targetUri = android.net.Uri.parse(uriStr);
            } else {
              boolean isVideo = safeMime.startsWith("video/");
              android.net.Uri collection = isVideo
                  ? android.provider.MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                  : android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
              String[] proj = new String[] { android.provider.BaseColumns._ID };
              android.database.Cursor cur = null;
              try {
                cur = activity.getContentResolver().query(collection, proj, null, null, android.provider.BaseColumns._ID + " DESC");
                if (cur != null && cur.moveToFirst()) {
                  long id = cur.getLong(0);
                  targetUri = android.content.ContentUris.withAppendedId(collection, id);
                }
              } catch (Throwable ignored) {
              } finally {
                if (cur != null) cur.close();
              }
            }

            android.content.Intent intent = new android.content.Intent(android.content.Intent.ACTION_VIEW);
            if (targetUri != null) {
              intent.setDataAndType(targetUri, safeMime);
              intent.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION | android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            } else {
              intent.setDataAndType(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, "image/*");
              intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
            }
            activity.startActivity(intent);
          } catch (Throwable e) {
            try {
              android.content.Intent fallback = new android.content.Intent(android.content.Intent.ACTION_VIEW, android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI);
              fallback.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
              activity.startActivity(fallback);
            } catch (Throwable ignored) {}
          }
        }
      });
    }

    @JavascriptInterface
    public void downloadAndInstallApk(final String apkUrl, final String expectedSha256) {
      if (zeissApkDownloading || apkUrl == null || apkUrl.trim().isEmpty()) return;
      zeissApkDownloading = true;
      new Thread(new Runnable() {
        @Override
        public void run() {
          java.io.File outFile = null;
          try {
            emitApkProgress(2, "Dang ket noi may chu cap nhat...");
            String currentUrl = apkUrl.trim();
            java.net.HttpURLConnection conn = null;
            for (int hop = 0; hop < 7; hop++) {
              java.net.URL u = new java.net.URL(currentUrl);
              conn = (java.net.HttpURLConnection) u.openConnection();
              conn.setConnectTimeout(20000);
              conn.setReadTimeout(30000);
              conn.setInstanceFollowRedirects(false);
              conn.setRequestProperty("User-Agent", "ZeissProUpdater/1.3");
              int code = conn.getResponseCode();
              if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) throw new Exception("Redirect rong");
                currentUrl = new java.net.URL(u, loc).toString();
                continue;
              }
              if (code < 200 || code >= 300) {
                throw new Exception("HTTP " + code);
              }
              break;
            }
            if (conn == null) throw new Exception("Khong mo duoc ket noi");

            long total = conn.getContentLengthLong();
            java.io.File dir = new java.io.File(activity.getCacheDir(), "zeiss_updates");
            if (!dir.exists()) dir.mkdirs();
            outFile = new java.io.File(dir, "Zeiss-Pro-update.apk");
            if (outFile.exists()) outFile.delete();

            java.security.MessageDigest md = java.security.MessageDigest.getInstance("SHA-256");
            java.io.InputStream in = conn.getInputStream();
            java.io.FileOutputStream fos = new java.io.FileOutputStream(outFile);
            byte[] buf = new byte[16384];
            long downloaded = 0L;
            int lastPct = 2;
            int n;
            try {
              while ((n = in.read(buf)) != -1) {
                fos.write(buf, 0, n);
                md.update(buf, 0, n);
                downloaded += n;
                if (total > 0) {
                  int pct = (int) Math.min(97, Math.max(3, (downloaded * 95L) / total));
                  if (pct >= lastPct + 2) {
                    lastPct = pct;
                    double mb = downloaded / (1024.0 * 1024.0);
                    double tmb = total / (1024.0 * 1024.0);
                    emitApkProgress(pct, String.format(java.util.Locale.US, "Dang tai APK: %d%% (%.1f/%.1f MB)", pct, mb, tmb));
                  }
                }
              }
              fos.flush();
            } finally {
              try { fos.close(); } catch (Throwable ignored) {}
              try { in.close(); } catch (Throwable ignored) {}
              conn.disconnect();
            }

            if (expectedSha256 != null && expectedSha256.trim().length() == 64) {
              emitApkProgress(98, "Dang xac thuc SHA-256...");
              byte[] digest = md.digest();
              StringBuilder sb = new StringBuilder();
              for (byte b : digest) sb.append(String.format("%02x", b));
              if (!sb.toString().equalsIgnoreCase(expectedSha256.trim())) {
                outFile.delete();
                emitApkProgress(0, "Tep cap nhat khong khop SHA-256, vui long thu lai.");
                return;
              }
            }

            emitApkProgress(100, "Dang mo trinh cai dat trong ung dung...");
            final java.io.File installFile = outFile;
            activity.runOnUiThread(new Runnable() {
              @Override
              public void run() {
                try {
                  if (android.os.Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
                    emitApkProgress(100, "Bat quyen cai dat cho Zeiss Pro roi quay lai bam cap nhat.");
                    android.content.Intent permIntent = new android.content.Intent(
                        android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        android.net.Uri.parse("package:" + activity.getPackageName())
                    );
                    permIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
                    activity.startActivity(permIntent);
                    return;
                  }
                  android.net.Uri apkUri = androidx.core.content.FileProvider.getUriForFile(
                      activity,
                      activity.getPackageName() + ".fileprovider",
                      installFile
                  );
                  android.content.Intent installIntent = new android.content.Intent(android.content.Intent.ACTION_VIEW);
                  installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                  installIntent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK | android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
                  activity.startActivity(installIntent);
                } catch (Throwable err) {
                  emitApkProgress(0, "Khong mo duoc trinh cai dat: " + err.getMessage());
                }
              }
            });
          } catch (Throwable err) {
            if (outFile != null && outFile.exists()) outFile.delete();
            emitApkProgress(0, "Loi tai cap nhat: " + err.getMessage());
          } finally {
            zeissApkDownloading = false;
          }
        }
      }).start();
    }
    // === ZEISS_V131_JAVA_END ===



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
// === ZEISS_V131_NATIVE_PREP_START ===
try {
  const mXmlPath = "android/app/src/main/AndroidManifest.xml";
  if (fs.existsSync(mXmlPath)) {
    let mXml = fs.readFileSync(mXmlPath, "utf8");
    for (const perm of ["android.permission.REQUEST_INSTALL_PACKAGES", "android.permission.VIBRATE"]) {
      if (!mXml.includes(perm)) {
        mXml = mXml.replace("<application", "    <uses-permission android:name=\"" + perm + "\" />\n    <application");
      }
    }
    if (!mXml.includes("android:screenOrientation")) {
      mXml = mXml.replace(/<activity([^>]*MainActivity[^>]*)>/, "<activity$1 android:screenOrientation=\"portrait\">");
    } else {
      mXml = mXml.replace(/android:screenOrientation="[^"]*"/, "android:screenOrientation=\"portrait\"");
    }
    fs.writeFileSync(mXmlPath, mXml, "utf8");
  }
  if (fs.existsSync("android/app/src/main")) {
    const fpDir = "android/app/src/main/res/xml";
    fs.mkdirSync(fpDir, { recursive: true });
    const fpXml = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n" +
      "<paths xmlns:android=\"http://schemas.android.com/apk/res/android\">\n" +
      "    <external-path name=\"my_images\" path=\".\" />\n" +
      "    <cache-path name=\"my_cache_images\" path=\".\" />\n" +
      "    <cache-path name=\"zeiss_updates\" path=\"zeiss_updates/\" />\n" +
      "    <files-path name=\"zeiss_files\" path=\".\" />\n" +
      "</paths>\n";
    fs.writeFileSync(fpDir + "/file_paths.xml", fpXml, "utf8");
  }
} catch (e) {
  console.warn("Warn v131 native prep:", e.message);
}
// === ZEISS_V131_NATIVE_PREP_END ===
