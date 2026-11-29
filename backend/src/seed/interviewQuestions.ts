import InterviewQuestion from "../models/interview/InterviewQuestion";

const questions = [
  {
    title: "Find the Missing Number",
    subject: "DSA",
    difficulty: "EASY",
    description:
      "Given an array containing distinct integers from 0 through n with exactly one value missing, return the missing value.",
    examples: [
      {
        input: "nums = [3, 0, 1]",
        output: "2",
        explanation: "The values 0, 1, and 3 are present, so 2 is missing.",
      },
    ],
    constraints: [
      "The array contains distinct integers.",
      "Every value is in the range from 0 through n.",
    ],
    tags: ["Array", "Math"],
    functionName: "missingNumber",
    starterCode: `function missingNumber(nums) {
  // Return the missing number.
}`,
    solutions: [
      {
        title: "Brute Force — Search for Each Candidate",
        approach:
          "Try every candidate from 0 through n. For each candidate, scan the array. The first candidate that is absent is the missing value.",
        code: `class Solution {
    public int missingNumber(int[] nums) {
        for (int candidate = 0; candidate <= nums.length; candidate++) {
            boolean found = false;
            for (int value : nums) {
                if (value == candidate) {
                    found = true;
                    break;
                }
            }
            if (!found) return candidate;
        }
        return -1;
    }
}`,
        dryRun:
          "For nums = [3, 0, 1], candidate 0 is present, candidate 1 is present, and candidate 2 is absent. Return 2.",
        timeComplexity: "O(n^2)",
        spaceComplexity: "O(1)",
      },
      {
        title: "Optimal — Expected Sum",
        approach:
          "The sum from 0 through n is n(n + 1)/2. Subtract the actual array sum to get the missing number.",
        code: `class Solution {
    public int missingNumber(int[] nums) {
        int n = nums.length;
        int expectedSum = n * (n + 1) / 2;
        int actualSum = 0;
        for (int value : nums) actualSum += value;
        return expectedSum - actualSum;
    }
}`,
        dryRun:
          "For nums = [3, 0, 1], n = 3, expectedSum = 6 and actualSum = 4. Return 6 - 4 = 2.",
        timeComplexity: "O(n)",
        spaceComplexity: "O(1)",
      },
    ],
    testCases: [
      { input: [[3, 0, 1]] },
      { input: [[0, 1]] },
      { input: [[9, 6, 4, 2, 3, 5, 7, 0, 1]] },
    ],
    isActive: true,
  },
  {
    title: "Longest Subarray with Target Sum",
    subject: "DSA",
    difficulty: "MEDIUM",
    description:
      "Given an integer array and a target value k, return the length of the longest contiguous subarray whose sum equals k.",
    examples: [
      {
        input: "nums = [1, -1, 5, -2, 3], k = 3",
        output: "4",
      },
    ],
    constraints: [
      "The array may contain positive, negative, and zero values.",
    ],
    tags: ["Array", "Hash Map", "Prefix Sum"],
    functionName: "longestSubarray",
    starterCode: `function longestSubarray(nums, k) {
  // Return the longest matching subarray length.
}`,
    solutions: [
      {
        title: "Brute Force — Check Every Subarray",
        approach:
          "Try each starting index and extend the subarray with a running sum. Whenever the sum equals k, update the longest length.",
        code: `class Solution {
    public int longestSubarray(int[] nums, int k) {
        int n = nums.length;
        int maxLen = 0;

        for (int i = 0; i < n; i++) {
            int sum = 0;
            for (int j = i; j < n; j++) {
                sum += nums[j];
                if (sum == k) {
                    maxLen = Math.max(maxLen, j - i + 1);
                }
            }
        }
        return maxLen;
    }
}`,
        dryRun:
          "For nums = [1, -1, 5, -2, 3], k = 3, starting at index 0 the running sums are 1, 0, 5, 3, 6. The subarray [1, -1, 5, -2] has length 4, so the answer is 4.",
        timeComplexity: "O(n^2)",
        spaceComplexity: "O(1)",
      },
      {
        title: "Optimal — Prefix Sum + HashMap",
        approach:
          "If the current prefix sum is sum, a previous prefix sum of sum - k identifies a subarray summing to k. Store only the first index for each prefix sum, since that produces the longest range. Seed the map with prefix sum 0 at index -1 to handle ranges starting at index 0. This works with positive, negative, and zero values.",
        code: `import java.util.HashMap;

class Solution {
    public int longestSubarray(int[] nums, int k) {
        HashMap<Integer, Integer> firstIndex = new HashMap<>();
        int sum = 0;
        int maxLen = 0;
        firstIndex.put(0, -1);

        for (int i = 0; i < nums.length; i++) {
            sum += nums[i];
            int required = sum - k;

            if (firstIndex.containsKey(required)) {
                int len = i - firstIndex.get(required);
                maxLen = Math.max(maxLen, len);
            }
            if (!firstIndex.containsKey(sum)) {
                firstIndex.put(sum, i);
            }
        }
        return maxLen;
    }
}`,
        dryRun:
          "For nums = [1, -1, 5, -2, 3], k = 3, start with sum = 0 and map {0:-1}. At index 3, sum = 3 and required = sum - k = 0. The stored index is -1, so the length is 3 - (-1) = 4. Return 4.",
        timeComplexity: "O(n) average",
        spaceComplexity: "O(n)",
      },
    ],
    testCases: [
      { input: [[1, -1, 5, -2, 3], 3] },
      { input: [[-2, -1, 2, 1], 1] },
      { input: [[1, 2, 3], 7] },
    ],
    isActive: true,
  },
  {
    title: "Minimum Number of Coins",
    subject: "DSA",
    difficulty: "MEDIUM",
    description:
      "Given coin denominations and a target amount, return the minimum number of coins needed to make that amount, or -1 if it cannot be made.",
    examples: [
      {
        input: "coins = [1, 2, 5], amount = 11",
        output: "3",
        explanation: "Two 5-value coins and one 1-value coin make 11.",
      },
    ],
    constraints: [
      "Each denomination may be used any number of times.",
      "The target amount is a non-negative integer.",
    ],
    tags: ["Dynamic Programming", "Array"],
    functionName: "minimumCoins",
    starterCode: `function minimumCoins(coins, amount) {
  // Return the minimum coin count, or -1 if impossible.
}`,
    solutions: [
      {
        title: "Brute Force — Recursion",
        approach:
          "Try every denomination for the current remaining amount. Recursively solve the smaller amount and take one plus the minimum valid result. Return -1 if no combination reaches zero.",
        code: `class Solution {
    public int coinChange(int[] coins, int amount) {
        int answer = solve(coins, amount);
        return answer == Integer.MAX_VALUE ? -1 : answer;
    }

    private int solve(int[] coins, int amount) {
        if (amount == 0) return 0;
        if (amount < 0) return Integer.MAX_VALUE;

        int minCoins = Integer.MAX_VALUE;
        for (int coin : coins) {
            int result = solve(coins, amount - coin);
            if (result != Integer.MAX_VALUE) {
                minCoins = Math.min(minCoins, 1 + result);
            }
        }
        return minCoins;
    }
}`,
        dryRun:
          "For coins = [1, 2, 5] and amount = 11, recursion explores each first coin. One successful path is 11 -> 6 -> 1 -> 0, using 5, 5, and 1: three coins.",
        timeComplexity: "Exponential",
        spaceComplexity: "O(amount) recursion stack",
      },
      {
        title: "Better — Recursion + Memoization",
        approach:
          "Use the same recursive choices, but cache the minimum coin count for each remaining amount. This avoids recomputing the same subproblem.",
        code: `import java.util.Arrays;

class Solution {
    public int coinChange(int[] coins, int amount) {
        int[] memo = new int[amount + 1];
        Arrays.fill(memo, -2);
        int answer = solve(coins, amount, memo);
        return answer == Integer.MAX_VALUE ? -1 : answer;
    }

    private int solve(int[] coins, int amount, int[] memo) {
        if (amount == 0) return 0;
        if (amount < 0) return Integer.MAX_VALUE;
        if (memo[amount] != -2) return memo[amount];

        int minCoins = Integer.MAX_VALUE;
        for (int coin : coins) {
            int result = solve(coins, amount - coin, memo);
            if (result != Integer.MAX_VALUE) {
                minCoins = Math.min(minCoins, 1 + result);
            }
        }
        memo[amount] = minCoins;
        return minCoins;
    }
}`,
        dryRun:
          "For coins = [1, 2, 5] and amount = 11, the first calculation of each remainder is saved. When another branch reaches that remainder, its cached minimum is reused instead of exploring the same subtree again.",
        timeComplexity: "O(n × amount)",
        spaceComplexity: "O(amount)",
      },
      {
        title: "Optimal — Bottom-Up Dynamic Programming",
        approach:
          "Let dp[i] be the minimum coins needed to form amount i. Start with dp[0] = 0. For every amount, try every coin that fits and update dp[i] = min(dp[i], 1 + dp[i - coin]).",
        code: `import java.util.Arrays;

class Solution {
    public int coinChange(int[] coins, int amount) {
        int[] dp = new int[amount + 1];
        Arrays.fill(dp, amount + 1);
        dp[0] = 0;

        for (int i = 1; i <= amount; i++) {
            for (int coin : coins) {
                if (coin <= i) {
                    dp[i] = Math.min(dp[i], 1 + dp[i - coin]);
                }
            }
        }
        return dp[amount] > amount ? -1 : dp[amount];
    }
}`,
        dryRun:
          "For coins = [1, 2, 5] and amount = 11, the DP table builds from 0 upward. It reaches dp[5] = 1, dp[10] = 2, and dp[11] = 3 (5 + 5 + 1). Return 3.",
        timeComplexity: "O(n × amount)",
        spaceComplexity: "O(amount)",
      },
    ],
    testCases: [
      { input: [[1, 2, 5], 11] },
      { input: [[2], 3] },
      { input: [[1], 0] },
    ],
    isActive: true,
  },
];

export async function seedInterviewQuestions() {
  for (const question of questions) {
    const {
      functionName,
      starterCode,
      solutions,
      testCases,
      ...questionDetails
    } = question;

    await InterviewQuestion.updateOne(
      { title: question.title, subject: question.subject },
      {
        $setOnInsert: questionDetails,
        $set: {
          functionName,
          starterCode,
          solutions,
          testCases,
        },
      },
      { upsert: true },
    );
  }

  console.log("Interview questions seeded");
}
