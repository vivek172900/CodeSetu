function isIntegerArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length <= 10000 &&
    value.every((item) => Number.isSafeInteger(item))
  );
}

export function calculateOptimalExpectedResult(
  functionName: string | undefined,
  args: unknown[],
): number {
  if (functionName === "missingNumber") {
    const [numbers] = args;
    if (!isIntegerArray(numbers)) throw new Error("INVALID_TEST_INPUT");

    const n = numbers.length;
    return (n * (n + 1)) / 2 - numbers.reduce((sum, value) => sum + value, 0);
  }

  if (functionName === "longestSubarray") {
    const [numbers, target] = args;
    if (
      !isIntegerArray(numbers) ||
      typeof target !== "number" ||
      !Number.isSafeInteger(target)
    ) {
      throw new Error("INVALID_TEST_INPUT");
    }

    const firstIndex = new Map<number, number>([[0, -1]]);
    let prefixSum = 0;
    let longest = 0;
    for (let index = 0; index < numbers.length; index += 1) {
      prefixSum += numbers[index] ?? 0;
      const start = firstIndex.get(prefixSum - target);
      if (start !== undefined) longest = Math.max(longest, index - start);
      if (!firstIndex.has(prefixSum)) firstIndex.set(prefixSum, index);
    }
    return longest;
  }

  if (functionName === "minimumCoins") {
    const [coins, amount] = args;
    if (
      !isIntegerArray(coins) ||
      coins.some((coin) => coin <= 0) ||
      typeof amount !== "number" ||
      !Number.isSafeInteger(amount) ||
      amount < 0 ||
      amount > 100000
    ) {
      throw new Error("INVALID_TEST_INPUT");
    }

    const target = amount;
    const best = Array<number>(target + 1).fill(Infinity);
    best[0] = 0;
    for (let total = 1; total <= target; total += 1) {
      for (const coin of coins) {
        if (coin <= total) {
          const previous = best[total - coin];
          if (previous !== undefined) {
            best[total] = Math.min(best[total] ?? Infinity, previous + 1);
          }
        }
      }
    }
    const result = best[target];
    return result !== undefined && Number.isFinite(result) ? result : -1;
  }

  throw new Error("OPTIMAL_REFERENCE_UNAVAILABLE");
}
