package fr.madrassa.gestion;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ImpressionPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
