package lightoff;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Turns off the light on the back of the frame when the frame starts. */
public class LightOff extends BroadcastReceiver {
  @Override public void onReceive(Context context, Intent intent) { Light.off(intent.getAction()); }
}
