package bot.grok.robotdriver;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private volatile boolean uiReady = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        splash.setKeepOnScreenCondition(() -> !uiReady);
        registerPlugin(RobotDriverLinkPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // If the web shell never reports ready, do not hold the splash forever.
        getWindow().getDecorView().postDelayed(() -> uiReady = true, 4000);
    }

    public void markUiReady() {
        uiReady = true;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
    }
}
