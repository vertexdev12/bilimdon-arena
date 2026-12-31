package uz.kundalik.app;
/** Argumentlar: at repeat after. test/recur.sh JS natijasi bilan solishtiradi. */
public class RecurCheck { public static void main(String[] x) { java.util.Scanner s = new java.util.Scanner(System.in);
  while (s.hasNext()) { long r = Recur.next(s.nextLong(), s.next(), s.nextLong()); System.out.println(r == Long.MAX_VALUE ? "null" : r); } } }
