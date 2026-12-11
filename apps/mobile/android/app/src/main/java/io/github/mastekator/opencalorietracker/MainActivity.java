package io.github.mastekator.opencalorietracker;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Reopened by the system or from the recent apps: the intent is the old one, and its link was already
        // handled. A new link comes through onNewIntent.
        Intent intent = getIntent();
        if (savedInstanceState != null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) {
            intent.setData(null);
        }
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
