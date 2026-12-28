package io.github.adrienlucas.autobabbel;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppSetupPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);

        // The back button belongs to the app first: it closes what is open or steps
        // back one screen. On the home screen the app goes to the background.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript(
                    "typeof window.autobabbelBack === 'function' && window.autobabbelBack() === true",
                    used -> {
                        if (!"true".equals(used)) moveTaskToBack(true);
                    }
                );
            }
        });
    }
}
