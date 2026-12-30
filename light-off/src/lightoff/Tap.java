package lightoff;

import android.app.Activity;
import android.os.Bundle;

/** Tapping the icon turns the light off and closes at once. The frame's Background Manage screen lists only apps with an icon. */
public class Tap extends Activity {
  @Override protected void onCreate(Bundle state) { super.onCreate(state); Light.off("tapped"); finish(); }
}
