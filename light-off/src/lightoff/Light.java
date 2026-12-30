package lightoff;

import android.util.Log;
import java.io.FileOutputStream;
import java.io.IOException;

final class Light {
  static void off(String why) {
    try (FileOutputStream light = new FileOutputStream("/dev/kb_pwr")) {
      light.write("0\n".getBytes());
      Log.i("LightOff", "off: " + why);
    } catch (IOException e) {
      Log.e("LightOff", "could not turn the light off", e);
    }
  }
}
