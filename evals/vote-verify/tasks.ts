/**
 * Vote-verify code-task eval set (VV01-VV12). Frozen 2026-12-06 before any
 * measurement; do not retune post-hoc. Each task is a prompt plus a
 * deterministic `node --test` checker: the candidate writes `solution.js`
 * exporting one function (or factory) via `module.exports`, the checker runs
 * it. Verification is execution only, never a model judgement.
 */
export interface VoteVerifyEvalTask {
  id: string;
  title: string;
  prompt: string;
  test: string;
}

const CODE_ONLY =
  "Reply with only the JavaScript code in a single ```js fenced block, no explanation.";

function task(id: string, title: string, body: string, test: string): VoteVerifyEvalTask {
  return { id, title, prompt: `${body}\n\n${CODE_ONLY}`, test };
}

const HEADER = `const test = require("node:test");\nconst assert = require("node:assert/strict");\nconst solution = require("./solution.js");\n`;

export const VOTE_VERIFY_TASKS: readonly VoteVerifyEvalTask[] = [
  task(
    "VV01",
    "sumEven",
    "Implement the function `sumEven(numbers)` in JavaScript. It returns the sum of all even numbers in the array `numbers`. Examples: sumEven([1, 2, 3, 4]) is 6, sumEven([]) is 0, sumEven([1, 3, 5]) is 0. Export it with `module.exports = sumEven;`.",
    `${HEADER}
test("sums the even numbers", () => {
  assert.equal(solution([1, 2, 3, 4]), 6);
  assert.equal(solution([]), 0);
  assert.equal(solution([1, 3, 5]), 0);
  assert.equal(solution([-2, 2, 3]), 0);
  assert.equal(solution([10, 20]), 30);
});
`,
  ),
  task(
    "VV02",
    "fizzBuzz",
    "Implement the function `fizzBuzz(n)` in JavaScript. It returns an array of the numbers from 1 to `n`, where multiples of 3 are replaced by the string \"Fizz\", multiples of 5 by \"Buzz\", and multiples of both by \"FizzBuzz\". Example: fizzBuzz(5) is [1, 2, \"Fizz\", 4, \"Buzz\"]. Export it with `module.exports = fizzBuzz;`.",
    `${HEADER}
test("builds the fizzbuzz sequence", () => {
  assert.deepEqual(solution(5), [1, 2, "Fizz", 4, "Buzz"]);
  assert.deepEqual(solution(15), [1, 2, "Fizz", 4, "Buzz", "Fizz", 7, 8, "Fizz", "Buzz", 11, "Fizz", 13, 14, "FizzBuzz"]);
  assert.deepEqual(solution(1), [1]);
});
`,
  ),
  task(
    "VV03",
    "isPalindrome",
    "Implement the function `isPalindrome(text)` in JavaScript. It returns true when `text` reads the same forwards and backwards ignoring case and ignoring all non-alphanumeric characters. Examples: isPalindrome(\"A man, a plan, a canal: Panama\") is true, isPalindrome(\"hello\") is false, isPalindrome(\"\") is true. Export it with `module.exports = isPalindrome;`.",
    `${HEADER}
test("ignores case and punctuation", () => {
  assert.equal(solution("A man, a plan, a canal: Panama"), true);
  assert.equal(solution("hello"), false);
  assert.equal(solution(""), true);
  assert.equal(solution("No 'x' in Nixon"), true);
  assert.equal(solution("race a car"), false);
});
`,
  ),
  task(
    "VV04",
    "chunk",
    "Implement the function `chunk(array, size)` in JavaScript. It splits `array` into consecutive groups of `size` elements; the last group may be shorter. Examples: chunk([1, 2, 3, 4, 5], 2) is [[1, 2], [3, 4], [5]], chunk([], 3) is []. Export it with `module.exports = chunk;`.",
    `${HEADER}
test("splits into chunks", () => {
  assert.deepEqual(solution([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(solution([], 3), []);
  assert.deepEqual(solution([1, 2], 5), [[1, 2]]);
  assert.deepEqual(solution([1, 2, 3], 1), [[1], [2], [3]]);
});
`,
  ),
  task(
    "VV05",
    "flattenDeep",
    "Implement the function `flattenDeep(array)` in JavaScript. It returns a new array with all nested arrays flattened to any depth, preserving order. Examples: flattenDeep([1, [2, [3, [4]], 5]]) is [1, 2, 3, 4, 5], flattenDeep([]) is []. Export it with `module.exports = flattenDeep;`.",
    `${HEADER}
test("flattens to any depth", () => {
  assert.deepEqual(solution([1, [2, [3, [4]], 5]]), [1, 2, 3, 4, 5]);
  assert.deepEqual(solution([]), []);
  assert.deepEqual(solution([1, 2]), [1, 2]);
  assert.deepEqual(solution([[[1]], [[2]]]), [1, 2]);
});
`,
  ),
  task(
    "VV06",
    "deepEqual",
    "Implement the function `deepEqual(a, b)` in JavaScript. It returns true when `a` and `b` are deeply equal JSON values: primitives compare by value, arrays compare element by element, plain objects compare by keys and values regardless of key order, and null is only equal to null. Examples: deepEqual({x: [1, {y: 2}]}, {x: [1, {y: 2}]}) is true, deepEqual({x: 1}, {x: 2}) is false, deepEqual(1, \"1\") is false. Export it with `module.exports = deepEqual;`.",
    `${HEADER}
test("compares JSON values deeply", () => {
  assert.equal(solution({ x: [1, { y: 2 }] }, { x: [1, { y: 2 }] }), true);
  assert.equal(solution({ x: 1 }, { x: 2 }), false);
  assert.equal(solution(1, "1"), false);
  assert.equal(solution([1, 2], [1, 2, 3]), false);
  assert.equal(solution(null, null), true);
  assert.equal(solution(null, 0), false);
  assert.equal(solution({ a: 1, b: 2 }, { b: 2, a: 1 }), true);
  assert.equal(solution({ a: undefined }, {}), false);
});
`,
  ),
  task(
    "VV07",
    "memoize",
    "Implement the function `memoize(fn)` in JavaScript. It returns a new function that calls `fn` once per distinct set of arguments and returns the cached result on repeats. Arguments are compared by their JSON representation. Example: with a counting function, memoize(fn)(2) then memoize(fn)(2) calls fn once, while memoize(fn)(3) calls it again. Export it with `module.exports = memoize;`.",
    `${HEADER}
test("caches by arguments", () => {
  let calls = 0;
  const add = (a, b) => { calls += 1; return a + b; };
  const memo = solution(add);
  assert.equal(memo(2, 3), 5);
  assert.equal(memo(2, 3), 5);
  assert.equal(calls, 1);
  assert.equal(memo(3, 2), 5);
  assert.equal(calls, 2);
  assert.equal(memo(2, 3), 5);
  assert.equal(calls, 2);
});
`,
  ),
  task(
    "VV08",
    "parseQuery",
    "Implement the function `parseQuery(query)` in JavaScript. It parses a URL query string into an object: keys and values are decoded with decodeURIComponent, a key that appears more than once maps to an array of its values in order, a key with no `=` maps to an empty string, and a leading `?` is ignored. Examples: parseQuery(\"?a=1&b=2&a=3\") is {a: [\"1\", \"3\"], b: \"2\"}, parseQuery(\"a=hello%20world\") is {a: \"hello world\"}, parseQuery(\"\") is {}. Export it with `module.exports = parseQuery;`.",
    `${HEADER}
test("parses query strings", () => {
  assert.deepEqual(solution("?a=1&b=2&a=3"), { a: ["1", "3"], b: "2" });
  assert.deepEqual(solution("a=hello%20world"), { a: "hello world" });
  assert.deepEqual(solution(""), {});
  assert.deepEqual(solution("a="), { a: "" });
  assert.deepEqual(solution("a"), { a: "" });
  assert.deepEqual(solution("a=1&a=2&a=3"), { a: ["1", "2", "3"] });
});
`,
  ),
  task(
    "VV09",
    "createLru",
    "Implement the function `createLru(capacity)` in JavaScript. It returns an object with `get(key)` and `put(key, value)` forming a least-recently-used cache of at most `capacity` entries: `get` returns the stored value or undefined and marks the key as most recently used; `put` stores the value and, when the cache is full, evicts the least recently used key; putting an existing key updates its value and marks it most recently used. Example: const c = createLru(2); c.put(\"a\", 1); c.put(\"b\", 2); c.get(\"a\"); c.put(\"c\", 3); c.get(\"b\") is undefined. Export it with `module.exports = createLru;`.",
    `${HEADER}
test("evicts the least recently used key", () => {
  const c = solution(2);
  c.put("a", 1);
  c.put("b", 2);
  assert.equal(c.get("a"), 1);
  c.put("c", 3);
  assert.equal(c.get("b"), undefined);
  assert.equal(c.get("a"), 1);
  assert.equal(c.get("c"), 3);
  c.put("a", 10);
  c.put("d", 4);
  assert.equal(c.get("c"), undefined);
  assert.equal(c.get("a"), 10);
  assert.equal(c.get("d"), 4);
  assert.equal(c.get("missing"), undefined);
});
`,
  ),
  task(
    "VV10",
    "createEmitter",
    "Implement the function `createEmitter()` in JavaScript. It returns an object with `on(event, listener)`, `off(event, listener)`, `once(event, listener)` and `emit(event, ...args)`: `on` registers a listener, `emit` calls every listener registered for that event with the given arguments in registration order, `off` removes that listener, and `once` registers a listener that fires at most one time. Example: const e = createEmitter(); e.once(\"hi\", (x) => console.log(x)); e.emit(\"hi\", 1); e.emit(\"hi\", 2); logs 1 only. Export it with `module.exports = createEmitter;`.",
    `${HEADER}
test("registers, emits, removes and fires once", () => {
  const e = solution();
  const seen = [];
  e.on("a", (x) => seen.push(["first", x]));
  e.on("a", (x) => seen.push(["second", x]));
  e.emit("a", 1);
  assert.deepEqual(seen, [["first", 1], ["second", 1]]);
  const once = (x) => seen.push(["once", x]);
  e.once("a", once);
  e.emit("a", 2);
  e.emit("a", 3);
  assert.equal(seen.filter((s) => s[0] === "once").length, 1);
  const removable = (x) => seen.push(["gone", x]);
  e.on("b", removable);
  e.off("b", removable);
  e.emit("b", 9);
  assert.equal(seen.filter((s) => s[0] === "gone").length, 0);
  e.emit("missing", 1);
});
`,
  ),
  task(
    "VV11",
    "binarySearch",
    "Implement the function `binarySearch(sorted, target)` in JavaScript. It returns the index of `target` in the ascending sorted array `sorted`, or -1 when `target` is not present. Examples: binarySearch([1, 3, 5, 7, 9], 7) is 3, binarySearch([1, 3, 5, 7, 9], 2) is -1, binarySearch([], 1) is -1. Export it with `module.exports = binarySearch;`.",
    `${HEADER}
test("finds the index or -1", () => {
  assert.equal(solution([1, 3, 5, 7, 9], 7), 3);
  assert.equal(solution([1, 3, 5, 7, 9], 2), -1);
  assert.equal(solution([], 1), -1);
  assert.equal(solution([5], 5), 0);
  assert.equal(solution([5], 4), -1);
  assert.equal(solution([1, 2, 3, 4, 5, 6, 7, 8], 8), 7);
});
`,
  ),
  task(
    "VV12",
    "topKFrequent",
    "Implement the function `topKFrequent(numbers, k)` in JavaScript. It returns the `k` most frequent values in `numbers`, as an array of length `k` with no duplicates. When frequencies tie, any of the tied values may be returned. Example: topKFrequent([1, 1, 1, 2, 2, 3], 2) is [1, 2] in some order. Export it with `module.exports = topKFrequent;`.",
    `${HEADER}
test("returns the k most frequent values", () => {
  const check = (input, k) => {
    const result = solution(input, k);
    assert.equal(result.length, k);
    assert.equal(new Set(result).size, k);
    const counts = new Map();
    for (const value of input) counts.set(value, (counts.get(value) ?? 0) + 1);
    for (const value of result) assert.ok(counts.has(value));
    const topCounts = [...counts.values()].sort((a, b) => b - a).slice(0, k).sort((a, b) => a - b);
    const gotCounts = result.map((value) => counts.get(value)).sort((a, b) => a - b);
    assert.deepEqual(gotCounts, topCounts);
  };
  check([1, 1, 1, 2, 2, 3], 2);
  check([4, 4, 4, 5, 5, 6, 6], 2);
  check([7], 1);
});
`,
  ),
];
