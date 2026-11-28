import type { RunLanguage } from "./runCode";

export type Template = {
  name: string;
  fileName: string;
  language: RunLanguage;
  code: string;
};

export const templates: Template[] = [
  {
    name: "Java",
    fileName: "Main.java",
    language: "java",
    code: `import java.util.*;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);

        System.out.println("Hello CodeSetu!");
    }
}`,
  },
  {
    name: "C++",
    fileName: "main.cpp",
    language: "cpp",
    code: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    cout << "Hello CodeSetu!" << endl;

    return 0;
}`,
  },
  {
    name: "C",
    fileName: "main.c",
    language: "c",
    code: `#include <stdio.h>

int main() {
    printf("Hello CodeSetu!\\n");

    return 0;
}`,
  },
  {
    name: "Python",
    fileName: "main.py",
    language: "python",
    code: `def main():
    print("Hello CodeSetu!")

if __name__ == "__main__":
    main()
`,
  },
  {
    name: "JavaScript",
    fileName: "main.js",
    language: "javascript",
    code: `function main() {
  console.log("Hello CodeSetu!");
}

main();
`,
  },
];
