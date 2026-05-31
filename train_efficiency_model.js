const brain = require('brain.js');
const fs = require('fs');

function calculateEfficiency(assigned, solved, rejected) {
  if (assigned === 0) return 0;
  
  let part1 = (solved / assigned) * 60;
  
  let part2 = 0;
  if (solved > 0) {
    part2 = ((solved - rejected) / solved) * 60;
  }
  
  return part1 + part2;
}

// Generate synthetic data
const trainingData = [];
for (let i = 0; i < 5000; i++) {
  const assigned = Math.floor(Math.random() * 50) + 1; // 1 to 50
  const solved = Math.floor(Math.random() * (assigned + 1)); // 0 to assigned
  const rejected = Math.floor(Math.random() * (solved + 1)); // 0 to solved
  
  const score = calculateEfficiency(assigned, solved, rejected);
  
  // Normalize data for Neural Network (0 to 1)
  trainingData.push({
    input: {
      assigned: assigned / 100,
      solved: solved / 100,
      rejected: rejected / 100
    },
    output: {
      score: score / 120 // Max possible score is 120 (60 + 60)
    }
  });
}

// Add some edge cases
trainingData.push({ input: { assigned: 0, solved: 0, rejected: 0 }, output: { score: 0 } });
trainingData.push({ input: { assigned: 10/100, solved: 10/100, rejected: 0 }, output: { score: 120/120 } });
trainingData.push({ input: { assigned: 10/100, solved: 5/100, rejected: 5/100 }, output: { score: 30/120 } });

// Create a Neural Network
const net = new brain.NeuralNetwork({ hiddenLayers: [10, 10] });

console.log('Training efficiency model... This might take a few seconds.');
net.train(trainingData, {
  iterations: 20000,
  errorThresh: 0.005,
  log: true,
  logPeriod: 100,
  learningRate: 0.1
});

const modelJSON = net.toJSON();
fs.writeFileSync('efficiency_model.json', JSON.stringify(modelJSON));
console.log('\nModel saved to efficiency_model.json');

// Test the model
const testData = { assigned: 20, solved: 15, rejected: 3 }; 
// Expected score: (15/20 * 60) + ((12/15) * 60) = 45 + 48 = 93
const result = net.run({
  assigned: testData.assigned / 100,
  solved: testData.solved / 100,
  rejected: testData.rejected / 100
});

console.log(`\nTest inputs: Assigned=${testData.assigned}, Solved=${testData.solved}, Rejected=${testData.rejected}`);
console.log(`Expected Score: ${calculateEfficiency(testData.assigned, testData.solved, testData.rejected).toFixed(2)}`);
console.log(`Predicted Score: ${(result.score * 120).toFixed(2)}`);
