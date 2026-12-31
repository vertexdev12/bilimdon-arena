package uz.kundalik.app;

import java.util.Calendar;

/** app/logic.js dagi next() bilan bir xil: `after` dan keyingi vaqt, bo'lmasa Long.MAX_VALUE. */
final class Recur {
    static long next(long at, String repeat, long after) {
        if (at > after) return at;
        int field, step = 1;
        double longest;
        if ("day".equals(repeat)) { field = Calendar.DAY_OF_YEAR; longest = 25 / 24.0; }
        else if ("week".equals(repeat)) { field = Calendar.DAY_OF_YEAR; step = 7; longest = 7.05; }
        else if ("month".equals(repeat)) { field = Calendar.MONTH; longest = 31.05; }
        else if ("year".equals(repeat)) { field = Calendar.YEAR; longest = 366.05; }
        else return Long.MAX_VALUE;
        int n = Math.max(0, (int) ((after - at) / 864e5 / longest) - 1);
        while (true) {
            Calendar c = Calendar.getInstance();
            c.setTimeInMillis(at);
            c.add(field, n * step);
            if (c.getTimeInMillis() > after) return c.getTimeInMillis();
            n++;
        }
    }
}
