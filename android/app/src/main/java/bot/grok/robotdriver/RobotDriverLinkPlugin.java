package bot.grok.robotdriver;

import android.Manifest;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.hardware.usb.UsbConstants;
import android.hardware.usb.UsbDevice;
import android.hardware.usb.UsbDeviceConnection;
import android.hardware.usb.UsbEndpoint;
import android.hardware.usb.UsbInterface;
import android.hardware.usb.UsbManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.view.WindowManager;
import android.provider.MediaStore;
import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

@CapacitorPlugin(
    name = "RobotDriverLink",
    permissions = {
        @Permission(alias = "camera", strings = { Manifest.permission.CAMERA })
    }
)
public class RobotDriverLinkPlugin extends Plugin {
    private static final UUID CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    private static final String PREFS = "robotdriver-link";
    private static final int REQ_BLE = 7101;
    private static final String ACTION_USB = "bot.grok.robotdriver.USB_PERMISSION";

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, BluetoothDevice> seenBle = new LinkedHashMap<>();
    private BluetoothGatt gatt;
    private String connectedId;
    private PluginCall pendingBlePermission;
    private PluginCall connectCall;
    private CountDownLatch writeLatch;
    private volatile int writeStatus = BluetoothGatt.GATT_FAILURE;
    private CountDownLatch subscribeLatch;
    private volatile int subscribeStatus = BluetoothGatt.GATT_FAILURE;
    private UsbDeviceConnection usbConnection;
    private UsbInterface usbInterface;
    private final List<UsbInterface> claimedUsb = new ArrayList<>();
    private String usbOpenId;
    private PluginCall pendingUsb;
    private boolean pendingUsbCamera;
    private BroadcastReceiver usbReceiver;

    @PluginMethod
    public void setKeepScreenOn(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
        call.resolve();
    }

    @PluginMethod
    public void bleAvailable(PluginCall call) {
        BluetoothAdapter adapter = adapter();
        JSObject result = new JSObject();
        result.put("available", adapter != null && adapter.isEnabled());
        call.resolve(result);
    }

    @PluginMethod
    public void blePick(PluginCall call) {
        if (!ensureBlePermissions(call)) return;
        startScan(call);
    }

    @PluginMethod
    public void bleRemembered(PluginCall call) {
        SharedPreferences prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSArray devices = new JSArray();
        String id = prefs.getString("ble-id", "");
        if (!id.isEmpty()) {
            JSObject row = new JSObject();
            row.put("id", id);
            row.put("name", prefs.getString("ble-name", "HUENIT"));
            devices.put(row);
        }
        JSObject result = new JSObject();
        result.put("devices", devices);
        call.resolve(result);
    }

    @PluginMethod
    public void bleConnect(PluginCall call) {
        if (!ensureBlePermissions(call)) return;
        String id = call.getString("id", "");
        BluetoothAdapter adapter = adapter();
        if (adapter == null || !adapter.isEnabled()) {
            call.reject("Bluetooth is off.");
            return;
        }
        BluetoothDevice device = seenBle.get(id);
        if (device == null) {
            try {
                device = adapter.getRemoteDevice(id);
            } catch (IllegalArgumentException error) {
                call.reject("That Bluetooth arm is no longer available.");
                return;
            }
        }
        closeGatt();
        connectCall = call;
        BluetoothDevice target = device;
        main.post(() -> {
            gatt = target.connectGatt(getContext(), false, gattCallback, BluetoothDevice.TRANSPORT_LE);
            main.postDelayed(() -> {
                if (connectCall == call) {
                    connectCall = null;
                    call.reject("Bluetooth connect timed out.");
                    closeGatt();
                }
            }, 12000);
        });
    }

    @PluginMethod
    public void bleDisconnect(PluginCall call) {
        closeGatt();
        call.resolve();
    }

    @PluginMethod
    public void bleServices(PluginCall call) {
        if (gatt == null) {
            call.reject("Bluetooth is not connected.");
            return;
        }
        JSArray services = new JSArray();
        for (BluetoothGattService service : gatt.getServices()) {
            JSObject row = new JSObject();
            row.put("uuid", service.getUuid().toString());
            JSArray characteristics = new JSArray();
            for (BluetoothGattCharacteristic characteristic : service.getCharacteristics()) {
                int props = characteristic.getProperties();
                JSObject item = new JSObject();
                item.put("uuid", characteristic.getUuid().toString());
                item.put("read", (props & BluetoothGattCharacteristic.PROPERTY_READ) != 0);
                item.put("write", (props & BluetoothGattCharacteristic.PROPERTY_WRITE) != 0);
                item.put("writeWithoutResponse", (props & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0);
                item.put("notify", (props & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0);
                item.put("indicate", (props & BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0);
                characteristics.put(item);
            }
            row.put("characteristics", characteristics);
            services.put(row);
        }
        JSObject result = new JSObject();
        result.put("services", services);
        call.resolve(result);
    }

    @PluginMethod
    public void bleWrite(PluginCall call) {
        if (gatt == null) {
            call.reject("Bluetooth is not connected.");
            return;
        }
        String encoded = call.getString("value", "");
        boolean withResponse = Boolean.TRUE.equals(call.getBoolean("withResponse", true));
        byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
        BluetoothGattCharacteristic characteristic = findCharacteristic("6e400002-b5a3-f393-e0a9-e50e24dcca9e");
        if (characteristic == null) {
            call.reject("The arm write characteristic is missing.");
            return;
        }
        new Thread(() -> {
            try {
                writeLatch = new CountDownLatch(1);
                writeStatus = BluetoothGatt.GATT_FAILURE;
                int type = withResponse
                    ? BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
                    : BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE;
                boolean started;
                if (Build.VERSION.SDK_INT >= 33) {
                    started = gatt.writeCharacteristic(characteristic, bytes, type) == BluetoothGatt.GATT_SUCCESS;
                } else {
                    characteristic.setWriteType(type);
                    characteristic.setValue(bytes);
                    started = gatt.writeCharacteristic(characteristic);
                }
                if (!started) {
                    call.reject("Bluetooth write did not start.");
                    return;
                }
                if (!writeLatch.await(2500, TimeUnit.MILLISECONDS) || writeStatus != BluetoothGatt.GATT_SUCCESS) {
                    call.reject("Bluetooth write failed.");
                    return;
                }
                call.resolve();
            } catch (Exception error) {
                call.reject(error.getMessage() == null ? "Bluetooth write failed." : error.getMessage());
            }
        }).start();
    }

    @PluginMethod
    public void bleSubscribe(PluginCall call) {
        if (gatt == null) {
            call.reject("Bluetooth is not connected.");
            return;
        }
        String uuid = call.getString("characteristic", "6e400003-b5a3-f393-e0a9-e50e24dcca9e");
        BluetoothGattCharacteristic characteristic = findCharacteristic(uuid);
        if (characteristic == null) {
            call.reject("The arm notify characteristic is missing.");
            return;
        }
        new Thread(() -> {
            try {
                if (!gatt.setCharacteristicNotification(characteristic, true)) {
                    call.reject("Could not subscribe to arm replies.");
                    return;
                }
                BluetoothGattDescriptor descriptor = characteristic.getDescriptor(CCCD);
                if (descriptor == null) {
                    call.reject("The arm notify descriptor is missing.");
                    return;
                }
                subscribeLatch = new CountDownLatch(1);
                subscribeStatus = BluetoothGatt.GATT_FAILURE;
                boolean started;
                if (Build.VERSION.SDK_INT >= 33) {
                    started = gatt.writeDescriptor(descriptor, BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE) == BluetoothGatt.GATT_SUCCESS;
                } else {
                    descriptor.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
                    started = gatt.writeDescriptor(descriptor);
                }
                if (!started || !subscribeLatch.await(2500, TimeUnit.MILLISECONDS) || subscribeStatus != BluetoothGatt.GATT_SUCCESS) {
                    call.reject("Could not subscribe to arm replies.");
                    return;
                }
                call.resolve();
            } catch (Exception error) {
                call.reject(error.getMessage() == null ? "Could not subscribe to arm replies." : error.getMessage());
            }
        }).start();
    }

    @Override
    public void load() {
        ensureUsbReceiver();
        ensureAttachReceiver();
        noteLaunchAttach();
        applyLandscapePreference(allowLandscapePref());
    }

    @PluginMethod
    public void usbPermit(PluginCall call) {
        String id = call.getString("id", "");
        UsbDevice device = findUsb(id);
        if (device == null) {
            call.reject("That USB device is gone.");
            return;
        }
        requestUsb(call, device, false);
    }

    @PluginMethod
    public void usbList(PluginCall call) {
        try {
            JSObject result = new JSObject();
            result.put("devices", usbRows(null, null, true));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("USB info could not be read.");
        }
    }

    @PluginMethod
    public void usbListAll(PluginCall call) {
        try {
            JSObject result = new JSObject();
            result.put("devices", usbRows(null, null, false));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("USB info could not be read.");
        }
    }

    @PluginMethod
    public void usbRequest(PluginCall call) {
        try {
            UsbManager manager = usbManager();
            if (manager == null) {
                call.reject("No camera found, check the cable carries data");
                return;
            }
            Integer vendor = call.getInt("vendorId");
            Integer product = call.getInt("productId");
            boolean acceptAll = Boolean.TRUE.equals(call.getBoolean("acceptAll", false));
            List<UsbDevice> matches = new ArrayList<>();
            for (UsbDevice device : manager.getDeviceList().values()) {
                if (device == null) continue;
                if (!acceptAll && vendor != null && device.getVendorId() != vendor) continue;
                if (!acceptAll && product != null && device.getProductId() != product) continue;
                matches.add(device);
            }
            if (matches.isEmpty()) {
                call.reject(acceptAll
                    ? "No camera found, check the cable carries data"
                    : "No USB arm found. Plug in the arm with a USB-C cable.");
                return;
            }
            if (matches.size() == 1 || !acceptAll) {
                requestUsb(call, matches.get(0), acceptAll);
                return;
            }
            String[] labels = new String[matches.size()];
            for (int i = 0; i < matches.size(); i++) {
                UsbDevice device = matches.get(i);
                labels[i] = String.format("%04x:%04x", device.getVendorId(), device.getProductId());
            }
            main.post(() -> {
                try {
                    new AlertDialog.Builder(getActivity())
                        .setTitle("Pick the camera")
                        .setItems(labels, (dialog, which) -> requestUsb(call, matches.get(which), true))
                        .setNegativeButton("Cancel", (dialog, which) -> call.reject("No camera was picked."))
                        .show();
                } catch (Exception error) {
                    call.reject("Allow USB access for RobotDriver");
                }
            });
        } catch (Exception error) {
            call.reject("Allow USB access for RobotDriver");
        }
    }

    private void requestUsb(PluginCall call, UsbDevice match, boolean cameraPick) {
        try {
            if (match == null) {
                call.reject("No camera found, check the cable carries data");
                return;
            }
            UsbManager manager = usbManager();
            if (manager == null) {
                call.reject("No camera found, check the cable carries data");
                return;
            }
            if (manager.hasPermission(match)) {
                finishUsbPick(call, match, cameraPick);
                return;
            }
            pendingUsb = call;
            pendingUsbCamera = cameraPick;
            ensureUsbReceiver();
            Intent intent = new Intent(ACTION_USB);
            intent.setPackage(getContext().getPackageName());
            int flags = Build.VERSION.SDK_INT >= 31 ? android.app.PendingIntent.FLAG_MUTABLE : 0;
            android.app.PendingIntent permission = android.app.PendingIntent.getBroadcast(getContext(), 0, intent, flags);
            manager.requestPermission(match, permission);
        } catch (Exception error) {
            pendingUsb = null;
            call.reject("Allow USB access for RobotDriver");
        }
    }

    private void finishUsbPick(PluginCall call, UsbDevice device, boolean cameraPick) {
        try {
            if (device == null) {
                call.reject("No camera found, check the cable carries data");
                return;
            }
            JSObject row = usbRow(device);
            String serial = row.optString("serialNumber", "");
            String product = row.optString("productName", "");
            String label = (product + " " + serial).toUpperCase();
            if (cameraPick && label.contains("HUEARM") && !label.contains("HUECAM")) {
                call.reject("That USB device is the arm. Pick the camera, often named HUECAM.");
                return;
            }
            call.resolve(row);
        } catch (Exception error) {
            call.reject("Allow USB access for RobotDriver");
        }
    }

    @PluginMethod
    public void uiReady(PluginCall call) {
        if (getActivity() instanceof MainActivity) ((MainActivity) getActivity()).markUiReady();
        call.resolve();
    }

    @PluginMethod
    public void setAllowLandscape(PluginCall call) {
        boolean allow = Boolean.TRUE.equals(call.getBoolean("allow", false));
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("allow-landscape", allow).apply();
        applyLandscapePreference(allow);
        call.resolve();
    }

    private boolean allowLandscapePref() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("allow-landscape", false);
    }

    private void applyLandscapePreference(boolean allow) {
        if (getActivity() == null) return;
        getActivity().runOnUiThread(() -> getActivity().setRequestedOrientation(
            allow ? ActivityInfo.SCREEN_ORIENTATION_FULL_USER : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
        ));
    }

    @PluginMethod
    public void usbOpen(PluginCall call) {
        String id = call.getString("id", "");
        UsbDevice device = findUsb(id);
        if (device == null) {
            call.reject("That USB device is gone.");
            return;
        }
        UsbManager manager = usbManager();
        if (!manager.hasPermission(device)) {
            call.reject("USB permission was not granted.");
            return;
        }
        closeUsb();
        UsbDeviceConnection connection = manager.openDevice(device);
        if (connection == null) {
            call.reject("Could not open the USB arm.");
            return;
        }
        usbConnection = connection;
        usbOpenId = id;
        JSArray interfaces = new JSArray();
        for (int i = 0; i < device.getInterfaceCount(); i++) {
            UsbInterface iface = device.getInterface(i);
            JSObject row = new JSObject();
            row.put("interfaceNumber", iface.getId());
            JSArray endpoints = new JSArray();
            for (int e = 0; e < iface.getEndpointCount(); e++) {
                UsbEndpoint endpoint = iface.getEndpoint(e);
                JSObject item = new JSObject();
                item.put("endpointNumber", endpoint.getEndpointNumber());
                item.put("direction", endpoint.getDirection() == UsbConstants.USB_DIR_IN ? "in" : "out");
                item.put("type", endpoint.getType() == UsbConstants.USB_ENDPOINT_XFER_BULK ? "bulk" : "other");
                endpoints.put(item);
            }
            row.put("endpoints", endpoints);
            interfaces.put(row);
        }
        JSObject result = new JSObject();
        result.put("interfaces", interfaces);
        call.resolve(result);
    }

    @PluginMethod
    public void usbClose(PluginCall call) {
        closeUsb();
        call.resolve();
    }

    @PluginMethod
    public void usbClaim(PluginCall call) {
        if (usbConnection == null) {
            call.reject("USB is not open.");
            return;
        }
        UsbDevice device = findUsb(usbOpenId);
        int number = call.getInt("interfaceNumber", 0);
        if (device == null) {
            call.reject("That USB device is gone.");
            return;
        }
        UsbInterface iface = null;
        for (int i = 0; i < device.getInterfaceCount(); i++) {
            if (device.getInterface(i).getId() == number) iface = device.getInterface(i);
        }
        if (iface == null || !usbConnection.claimInterface(iface, true)) {
            call.reject("Could not claim the USB arm.");
            return;
        }
        usbInterface = iface;
        if (!claimedUsb.contains(iface)) claimedUsb.add(iface);
        call.resolve();
    }

    @PluginMethod
    public void usbRelease(PluginCall call) {
        int number = call.getInt("interfaceNumber", -1);
        if (usbConnection != null) {
            for (int i = claimedUsb.size() - 1; i >= 0; i--) {
                UsbInterface claimed = claimedUsb.get(i);
                if (number < 0 || claimed.getId() == number) {
                    usbConnection.releaseInterface(claimed);
                    claimedUsb.remove(i);
                }
            }
        }
        usbInterface = claimedUsb.isEmpty() ? null : claimedUsb.get(claimedUsb.size() - 1);
        call.resolve();
    }

    @PluginMethod
    public void usbControlOut(PluginCall call) {
        if (usbConnection == null) {
            call.reject("USB is not open.");
            return;
        }
        int requestType = call.getInt("requestType", 0x40);
        int request = call.getInt("request", 0);
        int value = call.getInt("value", 0);
        int index = call.getInt("index", 0);
        String encoded = call.getString("data");
        byte[] bytes = encoded == null ? new byte[0] : Base64.decode(encoded, Base64.DEFAULT);
        int wrote = usbConnection.controlTransfer(requestType, request, value, index, bytes, bytes.length, 1000);
        if (wrote < 0) {
            call.reject("The USB arm rejected a setup command.");
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void usbBulkOut(PluginCall call) {
        UsbEndpoint endpoint = endpoint(call.getInt("endpoint", 0), false);
        if (endpoint == null || usbConnection == null) {
            call.reject("USB write endpoint is missing.");
            return;
        }
        byte[] bytes = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
        int offset = 0;
        while (offset < bytes.length) {
            int wrote = usbConnection.bulkTransfer(endpoint, bytes, offset, bytes.length - offset, 1000);
            if (wrote <= 0) {
                call.reject("USB write to the arm failed.");
                return;
            }
            offset += wrote;
        }
        call.resolve();
    }

    @PluginMethod
    public void requestCameraPermission(PluginCall call) {
        JSObject result = new JSObject();
        boolean granted = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
        if (granted) {
            result.put("granted", true);
            call.resolve(result);
            return;
        }
        requestPermissionForAlias("camera", call, "cameraPermissionResult");
    }

    @PermissionCallback
    private void cameraPermissionResult(PluginCall call) {
        JSObject result = new JSObject();
        boolean granted = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
        result.put("granted", granted);
        call.resolve(result);
    }

    @PluginMethod
    public void saveSharedText(PluginCall call) {
        String name = call.getString("name", "");
        String text = call.getString("text", "");
        if (name.isEmpty() || name.contains("/") || name.contains("..")) {
            call.reject("Backup file name is not allowed.");
            return;
        }
        try {
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver resolver = getContext().getContentResolver();
                Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                resolver.delete(collection, MediaStore.Downloads.DISPLAY_NAME + "=?", new String[]{name});
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, name);
                values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                Uri uri = resolver.insert(collection, values);
                if (uri == null) throw new Exception("Downloads folder is not available.");
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) throw new Exception("Downloads file could not be opened.");
                    out.write(bytes);
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("Downloads folder is not available.");
                try (FileOutputStream out = new FileOutputStream(new File(dir, name))) {
                    out.write(bytes);
                }
            }
            call.resolve();
        } catch (Exception error) {
            call.reject(error.getMessage() == null ? "Could not save the backup to Downloads." : error.getMessage());
        }
    }

    @PluginMethod
    public void readSharedText(PluginCall call) {
        String name = call.getString("name", "");
        JSObject result = new JSObject();
        result.put("text", "");
        if (name.isEmpty() || name.contains("/") || name.contains("..")) {
            call.resolve(result);
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver resolver = getContext().getContentResolver();
                Uri collection = MediaStore.Downloads.EXTERNAL_CONTENT_URI;
                try (android.database.Cursor cursor = resolver.query(
                    collection,
                    new String[]{MediaStore.Downloads._ID},
                    MediaStore.Downloads.DISPLAY_NAME + "=?",
                    new String[]{name},
                    MediaStore.Downloads.DATE_ADDED + " DESC"
                )) {
                    if (cursor != null && cursor.moveToFirst()) {
                        long id = cursor.getLong(0);
                        Uri uri = Uri.withAppendedPath(collection, String.valueOf(id));
                        try (InputStream in = resolver.openInputStream(uri)) {
                            result.put("text", readUtf8(in));
                        }
                    }
                }
            } else {
                File file = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), name);
                if (file.isFile()) {
                    try (FileInputStream in = new FileInputStream(file)) {
                        result.put("text", readUtf8(in));
                    }
                }
            }
        } catch (Exception ignored) {
            result.put("text", "");
        }
        call.resolve(result);
    }

    private static final String DIAG_FOLDER = "Documents/RobotDriver/diagnostics/";

    private Uri diagCollection() {
        return Build.VERSION.SDK_INT >= 29
            ? MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
            : null;
    }

    private File diagDir() {
        File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), "RobotDriver/diagnostics");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    @PluginMethod
    public void saveDiagReport(PluginCall call) {
        String name = call.getString("name", "");
        String text = call.getString("text", "");
        if (name.isEmpty() || name.contains("/") || name.contains("..")) {
            call.reject("Report file name is not allowed.");
            return;
        }
        try {
            byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver resolver = getContext().getContentResolver();
                Uri collection = diagCollection();
                resolver.delete(collection, MediaStore.MediaColumns.DISPLAY_NAME + "=? AND " + MediaStore.MediaColumns.RELATIVE_PATH + "=?", new String[]{name, DIAG_FOLDER});
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "text/plain");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, DIAG_FOLDER);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                Uri uri = resolver.insert(collection, values);
                if (uri == null) throw new Exception("Documents folder is not available.");
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out == null) throw new Exception("Report file could not be opened.");
                    out.write(bytes);
                }
                values.clear();
                values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
            } else {
                try (FileOutputStream out = new FileOutputStream(new File(diagDir(), name))) {
                    out.write(bytes);
                }
            }
            call.resolve();
        } catch (Exception error) {
            call.reject(error.getMessage() == null ? "Could not save the diagnostics report." : error.getMessage());
        }
    }

    @PluginMethod
    public void listDiagReports(PluginCall call) {
        JSObject result = new JSObject();
        JSArray names = new JSArray();
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver resolver = getContext().getContentResolver();
                try (android.database.Cursor cursor = resolver.query(
                    diagCollection(),
                    new String[]{MediaStore.MediaColumns.DISPLAY_NAME},
                    MediaStore.MediaColumns.RELATIVE_PATH + "=?",
                    new String[]{DIAG_FOLDER},
                    MediaStore.MediaColumns.DATE_MODIFIED + " ASC"
                )) {
                    if (cursor != null) {
                        while (cursor.moveToNext()) names.put(cursor.getString(0));
                    }
                }
            } else {
                File[] files = diagDir().listFiles();
                if (files != null) {
                    java.util.Arrays.sort(files, (a, b) -> Long.compare(a.lastModified(), b.lastModified()));
                    for (File file : files) if (file.isFile()) names.put(file.getName());
                }
            }
        } catch (Exception ignored) {
            // An empty list is fine when the folder is not readable yet.
        }
        result.put("names", names);
        call.resolve(result);
    }

    @PluginMethod
    public void readDiagReport(PluginCall call) {
        String name = call.getString("name", "");
        JSObject result = new JSObject();
        result.put("text", "");
        if (name.isEmpty() || name.contains("/") || name.contains("..")) {
            call.resolve(result);
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver resolver = getContext().getContentResolver();
                try (android.database.Cursor cursor = resolver.query(
                    diagCollection(),
                    new String[]{MediaStore.MediaColumns._ID},
                    MediaStore.MediaColumns.DISPLAY_NAME + "=? AND " + MediaStore.MediaColumns.RELATIVE_PATH + "=?",
                    new String[]{name, DIAG_FOLDER},
                    null
                )) {
                    if (cursor != null && cursor.moveToFirst()) {
                        Uri uri = Uri.withAppendedPath(diagCollection(), String.valueOf(cursor.getLong(0)));
                        try (InputStream in = resolver.openInputStream(uri)) {
                            result.put("text", readUtf8(in));
                        }
                    }
                }
            } else {
                File file = new File(diagDir(), name);
                if (file.isFile()) {
                    try (FileInputStream in = new FileInputStream(file)) {
                        result.put("text", readUtf8(in));
                    }
                }
            }
        } catch (Exception ignored) {
            result.put("text", "");
        }
        call.resolve(result);
    }

    @PluginMethod
    public void deleteDiagReport(PluginCall call) {
        String name = call.getString("name", "");
        if (name.isEmpty() || name.contains("/") || name.contains("..")) {
            call.resolve();
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                getContext().getContentResolver().delete(
                    diagCollection(),
                    MediaStore.MediaColumns.DISPLAY_NAME + "=? AND " + MediaStore.MediaColumns.RELATIVE_PATH + "=?",
                    new String[]{name, DIAG_FOLDER}
                );
            } else {
                File file = new File(diagDir(), name);
                if (file.isFile()) file.delete();
            }
        } catch (Exception ignored) {
            // Rotation can continue if one old file is already gone.
        }
        call.resolve();
    }

    private static String readUtf8(InputStream in) throws Exception {
        if (in == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int read;
        while ((read = in.read(buffer)) >= 0) out.write(buffer, 0, read);
        return out.toString(StandardCharsets.UTF_8.name());
    }

    @PluginMethod
    public void usbBulkIn(PluginCall call) {
        UsbEndpoint endpoint = endpoint(call.getInt("endpoint", 0), true);
        if (endpoint == null || usbConnection == null) {
            call.reject("USB read endpoint is missing.");
            return;
        }
        int length = call.getInt("length", 64);
        int timeout = call.getInt("timeoutMs", 40);
        byte[] buffer = new byte[length];
        int read = usbConnection.bulkTransfer(endpoint, buffer, buffer.length, timeout);
        JSObject result = new JSObject();
        if (read <= 0) {
            result.put("data", "");
        } else {
            result.put("data", Base64.encodeToString(buffer, 0, read, Base64.NO_WRAP));
        }
        call.resolve(result);
    }

    @Override
    protected void handleRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.handleRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_BLE || pendingBlePermission == null) return;
        PluginCall call = pendingBlePermission;
        pendingBlePermission = null;
        if (!blePermissionsGranted()) {
            call.reject("Bluetooth permission is needed.");
            return;
        }
        if ("blePick".equals(call.getMethodName())) startScan(call);
        else if ("bleConnect".equals(call.getMethodName())) bleConnect(call);
        else call.resolve();
    }

    private boolean ensureBlePermissions(PluginCall call) {
        if (blePermissionsGranted()) return true;
        pendingBlePermission = call;
        ActivityCompat.requestPermissions(getActivity(), blePermissionList(), REQ_BLE);
        return false;
    }

    private boolean blePermissionsGranted() {
        for (String permission : blePermissionList()) {
            if (ContextCompat.checkSelfPermission(getContext(), permission) != PackageManager.PERMISSION_GRANTED) return false;
        }
        return true;
    }

    private String[] blePermissionList() {
        if (Build.VERSION.SDK_INT >= 31) {
            return new String[] { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT };
        }
        return new String[] { Manifest.permission.ACCESS_FINE_LOCATION };
    }

    private void startScan(PluginCall call) {
        BluetoothAdapter adapter = adapter();
        if (adapter == null || !adapter.isEnabled()) {
            call.reject("Bluetooth is off.");
            return;
        }
        BluetoothLeScanner scanner = adapter.getBluetoothLeScanner();
        if (scanner == null) {
            call.reject("Bluetooth scan is not available.");
            return;
        }
        boolean acceptAll = Boolean.TRUE.equals(call.getBoolean("acceptAll", false));
        seenBle.clear();
        ScanCallback callback = new ScanCallback() {
            @Override
            public void onScanResult(int callbackType, ScanResult result) {
                BluetoothDevice device = result.getDevice();
                String name = device.getName();
                if (name == null && result.getScanRecord() != null) name = result.getScanRecord().getDeviceName();
                if (name == null) name = "";
                boolean huenit = name.regionMatches(true, 0, "HUENIT", 0, 6);
                if (!acceptAll && !huenit) return;
                seenBle.put(device.getAddress(), device);
            }
        };
        scanner.startScan(callback);
        main.postDelayed(() -> {
            scanner.stopScan(callback);
            List<BluetoothDevice> devices = new ArrayList<>(seenBle.values());
            if (devices.isEmpty()) {
                call.reject("No HUENIT arm found. Hold the arm button until it blinks blue, then try again.");
                return;
            }
            String[] labels = new String[devices.size()];
            for (int i = 0; i < devices.size(); i++) {
                String name = devices.get(i).getName();
                labels[i] = (name == null || name.isEmpty() ? "Bluetooth device" : name) + "  " + devices.get(i).getAddress();
            }
            new AlertDialog.Builder(getActivity())
                .setTitle("Choose the arm")
                .setItems(labels, (dialog, which) -> {
                    BluetoothDevice device = devices.get(which);
                    String name = device.getName();
                    JSObject result = new JSObject();
                    result.put("id", device.getAddress());
                    result.put("name", name == null || name.isEmpty() ? "HUENIT" : name);
                    call.resolve(result);
                })
                .setNegativeButton("Cancel", (dialog, which) -> call.reject("No arm picked."))
                .setOnCancelListener(dialog -> call.reject("No arm picked."))
                .show();
        }, 5000);
    }

    private final BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
        @Override
        public void onConnectionStateChange(BluetoothGatt callbackGatt, int status, int newState) {
            if (newState == BluetoothProfile.STATE_CONNECTED) {
                callbackGatt.requestMtu(247);
                callbackGatt.discoverServices();
                return;
            }
            if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                String id = connectedId;
                connectedId = null;
                if (connectCall != null) {
                    PluginCall call = connectCall;
                    connectCall = null;
                    call.reject("Bluetooth disconnected.");
                }
                if (id != null) {
                    JSObject event = new JSObject();
                    event.put("id", id);
                    notifyListeners("bleDisconnected", event);
                }
            }
        }

        @Override
        public void onMtuChanged(BluetoothGatt callbackGatt, int mtu, int status) {
            // Discovery already started. A larger MTU is optional.
        }

        @Override
        public void onServicesDiscovered(BluetoothGatt callbackGatt, int status) {
            PluginCall call = connectCall;
            connectCall = null;
            if (call == null) return;
            if (status != BluetoothGatt.GATT_SUCCESS) {
                call.reject("Could not read the arm Bluetooth services.");
                return;
            }
            connectedId = callbackGatt.getDevice().getAddress();
            String name = callbackGatt.getDevice().getName();
            getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString("ble-id", connectedId)
                .putString("ble-name", name == null ? "HUENIT" : name)
                .apply();
            call.resolve();
        }

        @Override
        public void onCharacteristicWrite(BluetoothGatt callbackGatt, BluetoothGattCharacteristic characteristic, int status) {
            writeStatus = status;
            if (writeLatch != null) writeLatch.countDown();
        }

        @Override
        public void onDescriptorWrite(BluetoothGatt callbackGatt, BluetoothGattDescriptor descriptor, int status) {
            subscribeStatus = status;
            if (subscribeLatch != null) subscribeLatch.countDown();
        }

        @Override
        public void onCharacteristicChanged(BluetoothGatt callbackGatt, BluetoothGattCharacteristic characteristic, byte[] value) {
            emitNotify(callbackGatt, characteristic, value);
        }

        @Override
        @SuppressWarnings("deprecation")
        public void onCharacteristicChanged(BluetoothGatt callbackGatt, BluetoothGattCharacteristic characteristic) {
            emitNotify(callbackGatt, characteristic, characteristic.getValue());
        }
    };

    private void emitNotify(BluetoothGatt callbackGatt, BluetoothGattCharacteristic characteristic, byte[] value) {
        if (value == null) return;
        JSObject event = new JSObject();
        event.put("id", callbackGatt.getDevice().getAddress());
        event.put("characteristic", characteristic.getUuid().toString());
        event.put("value", Base64.encodeToString(value, Base64.NO_WRAP));
        notifyListeners("bleNotify", event);
    }

    private BluetoothGattCharacteristic findCharacteristic(String uuid) {
        if (gatt == null) return null;
        UUID wanted = UUID.fromString(uuid);
        for (BluetoothGattService service : gatt.getServices()) {
            BluetoothGattCharacteristic characteristic = service.getCharacteristic(wanted);
            if (characteristic != null) return characteristic;
        }
        return null;
    }

    private void closeGatt() {
        if (gatt != null) {
            gatt.disconnect();
            gatt.close();
            gatt = null;
        }
        connectedId = null;
    }

    private BluetoothAdapter adapter() {
        BluetoothManager manager = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return manager == null ? null : manager.getAdapter();
    }

    private UsbManager usbManager() {
        try {
            return (UsbManager) getContext().getSystemService(Context.USB_SERVICE);
        } catch (Exception error) {
            return null;
        }
    }

    private UsbDevice findUsb(String id) {
        if (id == null) return null;
        UsbManager manager = usbManager();
        if (manager == null) return null;
        try {
            for (UsbDevice device : manager.getDeviceList().values()) {
                if (device != null && id.equals(device.getDeviceName())) return device;
            }
        } catch (Exception ignored) {
            return null;
        }
        return null;
    }

    private JSArray usbRows(Integer vendor, Integer product, boolean permittedOnly) {
        JSArray rows = new JSArray();
        UsbManager manager = usbManager();
        if (manager == null) return rows;
        for (UsbDevice device : manager.getDeviceList().values()) {
            if (device == null) continue;
            if (vendor != null && device.getVendorId() != vendor) continue;
            if (product != null && device.getProductId() != product) continue;
            boolean permitted = false;
            try {
                permitted = manager.hasPermission(device);
            } catch (Exception ignored) {
                permitted = false;
            }
            if (permittedOnly && !permitted) continue;
            rows.put(usbRow(device, permitted));
        }
        return rows;
    }

    private JSObject usbRow(UsbDevice device) {
        boolean permitted = false;
        try {
            UsbManager manager = usbManager();
            permitted = manager != null && manager.hasPermission(device);
        } catch (Exception ignored) {
            permitted = false;
        }
        return usbRow(device, permitted);
    }

    private JSObject usbRow(UsbDevice device, boolean permitted) {
        JSObject row = new JSObject();
        row.put("id", device.getDeviceName() == null ? "" : device.getDeviceName());
        row.put("vendorId", device.getVendorId());
        row.put("productId", device.getProductId());
        row.put("permitted", permitted);
        String serial = "";
        String manufacturer = "";
        String product = "";
        if (permitted) {
            try {
                serial = device.getSerialNumber();
            } catch (Exception ignored) {
                serial = "";
            }
            try {
                manufacturer = device.getManufacturerName();
            } catch (Exception ignored) {
                manufacturer = "";
            }
            try {
                product = device.getProductName();
            } catch (Exception ignored) {
                product = "";
            }
        }
        row.put("serialNumber", serial == null ? "" : serial);
        row.put("manufacturerName", manufacturer == null ? "" : manufacturer);
        row.put("productName", product == null ? "" : product);
        return row;
    }

    private UsbEndpoint endpoint(int number, boolean inbound) {
        int direction = inbound ? UsbConstants.USB_DIR_IN : UsbConstants.USB_DIR_OUT;
        List<UsbInterface> search = claimedUsb;
        if (search.isEmpty() && usbInterface != null) {
            search = new ArrayList<>();
            search.add(usbInterface);
        }
        for (UsbInterface iface : search) {
            for (int i = 0; i < iface.getEndpointCount(); i++) {
                UsbEndpoint endpoint = iface.getEndpoint(i);
                if (endpoint.getEndpointNumber() == number && endpoint.getDirection() == direction) return endpoint;
            }
        }
        return null;
    }

    private void closeUsb() {
        if (usbConnection != null) {
            for (UsbInterface claimed : claimedUsb) {
                try {
                    usbConnection.releaseInterface(claimed);
                } catch (Exception ignored) {
                }
            }
        }
        claimedUsb.clear();
        if (usbConnection != null) usbConnection.close();
        usbConnection = null;
        usbInterface = null;
        usbOpenId = null;
    }

    private BroadcastReceiver attachReceiver;

    private void ensureAttachReceiver() {
        if (attachReceiver != null) return;
        attachReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (intent == null) return;
                UsbDevice device;
                if (Build.VERSION.SDK_INT >= 33) {
                    device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice.class);
                } else {
                    device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE);
                }
                if (device == null || device.getVendorId() != 0x0403 || device.getProductId() != 0x6015) return;
                offerAttached(device);
            }
        };
        IntentFilter filter = new IntentFilter(UsbManager.ACTION_USB_DEVICE_ATTACHED);
        if (Build.VERSION.SDK_INT >= 33) {
            getContext().registerReceiver(attachReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getContext().registerReceiver(attachReceiver, filter);
        }
    }

    private void noteLaunchAttach() {
        try {
            if (getActivity() == null || getActivity().getIntent() == null) return;
            Intent intent = getActivity().getIntent();
            if (!UsbManager.ACTION_USB_DEVICE_ATTACHED.equals(intent.getAction())) return;
            UsbDevice device;
            if (Build.VERSION.SDK_INT >= 33) {
                device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice.class);
            } else {
                device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE);
            }
            if (device != null) offerAttached(device);
        } catch (Exception ignored) {
            // The web layer can still list USB devices after launch.
        }
    }

    private void offerAttached(UsbDevice device) {
        UsbManager manager = usbManager();
        if (manager == null || device == null) return;
        if (manager.hasPermission(device)) {
            notifyListeners("usbAttached", usbRow(device, true));
            return;
        }
        try {
            ensureUsbReceiver();
            Intent intent = new Intent(ACTION_USB);
            intent.setPackage(getContext().getPackageName());
            int flags = Build.VERSION.SDK_INT >= 31 ? android.app.PendingIntent.FLAG_MUTABLE : 0;
            android.app.PendingIntent permission = android.app.PendingIntent.getBroadcast(getContext(), 1, intent, flags);
            manager.requestPermission(device, permission);
        } catch (Exception ignored) {
            notifyListeners("usbAttached", usbRow(device, false));
        }
    }

    private void ensureUsbReceiver() {
        if (usbReceiver != null) return;
        usbReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                PluginCall call = pendingUsb;
                pendingUsb = null;
                try {
                    if (intent == null || !ACTION_USB.equals(intent.getAction())) {
                        if (call != null) call.reject("Allow USB access for RobotDriver");
                        return;
                    }
                    UsbDevice device;
                    if (Build.VERSION.SDK_INT >= 33) {
                        device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice.class);
                    } else {
                        device = intent.getParcelableExtra(UsbManager.EXTRA_DEVICE);
                    }
                    boolean granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false);
                    if (!granted || device == null) {
                        if (call != null) call.reject("Allow USB access for RobotDriver");
                        return;
                    }
                    if (call != null) finishUsbPick(call, device, pendingUsbCamera);
                    else notifyListeners("usbAttached", usbRow(device, true));
                } catch (Exception error) {
                    if (call != null) call.reject("Allow USB access for RobotDriver");
                }
            }
        };
        IntentFilter filter = new IntentFilter(ACTION_USB);
        if (Build.VERSION.SDK_INT >= 33) {
            getContext().registerReceiver(usbReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            getContext().registerReceiver(usbReceiver, filter);
        }
    }
}
