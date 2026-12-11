function twoSum(nums, target) {
  const seen = new Map(); // valor -> índice

  for (let i = 0; i < nums.length; i++) {
    const complemento = target - nums[i];

    if (seen.has(complemento)) {
      return [seen.get(complemento), i];
    }

    seen.set(nums[i], i);
  }

  return []; // nenhum par encontrado
}

console.log(twoSum([2, 7, 11, 15], 18)); // [0, 1]