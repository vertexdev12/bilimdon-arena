package uz.kundalik.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Bitta signal eng yaqin eslatmaga qo'yiladi; ishlaganda vaqti kelganlarni ko'rsatib, keyingisini qo'yadi. */
public class Alarms extends BroadcastReceiver {
    static final String CHANNEL = "eslatma";

    @Override public void onReceive(Context c, Intent i) { run(c, null); }

    /** fresh != null bo'lsa, avval eski ro'yxatdan vaqti kelganlar ko'rsatiladi, keyin ro'yxat almashadi. */
    static synchronized void run(Context c, String fresh) {
        SharedPreferences p = c.getSharedPreferences("alarms", Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        long last = Math.min(p.getLong("last", now), now);
        String list = p.getString("list", "[]");
        try {
            JSONArray a = new JSONArray(list);
            for (int n = 0; n < a.length(); n++) {
                JSONObject o = a.getJSONObject(n);
                if (Recur.next(o.getLong("at"), o.getString("repeat"), last) <= now) show(c, o);
            }
            if (fresh != null) { list = fresh; a = new JSONArray(fresh); }
            long soon = Long.MAX_VALUE;
            for (int n = 0; n < a.length(); n++) {
                JSONObject o = a.getJSONObject(n);
                soon = Math.min(soon, Recur.next(o.getLong("at"), o.getString("repeat"), now));
            }
            p.edit().putString("list", list).putLong("last", now).commit();
            set(c, soon);
        } catch (JSONException e) {
            android.util.Log.e("Kundalik", "Eslatmalar ro'yxati o'qilmadi", e);
        }
    }

    private static void set(Context c, long when) {
        AlarmManager m = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent pi = PendingIntent.getBroadcast(c, 0, new Intent(c, Alarms.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (when == Long.MAX_VALUE) { m.cancel(pi); return; }
        if (Build.VERSION.SDK_INT < 31 || m.canScheduleExactAlarms()) m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
        else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
    }

    static void channel(Context c) {
        if (Build.VERSION.SDK_INT >= 26)
            c.getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, "Eslatmalar", NotificationManager.IMPORTANCE_HIGH));
    }

    @SuppressWarnings("deprecation")
    private static void show(Context c, JSONObject o) throws JSONException {
        channel(c);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL)
            : new Notification.Builder(c).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        String body = o.optString("body");
        b.setSmallIcon(R.drawable.ic_note).setColor(0xFFC2204F).setContentTitle(o.getString("title")).setContentText(body)
            .setStyle(new Notification.BigTextStyle().bigText(body)).setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(o.getString("id"), 1, b.build());
    }
}
