import java.util.Scanner;

public class prova {
public static void main(String[] args) {
        Scanner myObj = new Scanner(System.in);
        System.out.println("enter value");
        String a = myObj.nextLine();
        double div=Double.parseDouble(a);
        double out = 1/div;
        System.out.println(out);
    }
}