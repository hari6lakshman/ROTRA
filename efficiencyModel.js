const fs = require('fs');
const path = require('path');

class EfficiencyModel {
    constructor() {
        // We initialize random weights. The model will learn that w1=60 and w2=40.
        // It uses the inputs: x1 = (Solved/Assigned) and x2 = ((Solved-Rejected)/Solved)
        this.w1 = Math.random() * 10;
        this.w2 = Math.random() * 10;
        this.learningRate = 0.01;
        this.modelPath = path.join(__dirname, 'efficiency_weights.json');
    }

    predict(assigned, solved, rejected) {
        if (assigned === 0) return 0;
        let x1 = solved / assigned;
        let x2 = solved > 0 ? (solved - rejected) / solved : 0;
        
        let score = (this.w1 * x1) + (this.w2 * x2); 
        return Math.max(0, Math.min(100, score)); // Cap between 0 and 100
    }

    train(data, epochs = 2000) {
        console.log("Training local efficiency model...");
        for (let i = 0; i < epochs; i++) {
            let totalError = 0;
            for (let row of data) {
                let { assigned, solved, rejected, target } = row;

                if (assigned === 0) continue;
                let x1 = solved / assigned;
                let x2 = solved > 0 ? (solved - rejected) / solved : 0;

                let prediction = (this.w1 * x1) + (this.w2 * x2);
                let error = target - prediction;
                totalError += Math.abs(error);

                // Gradient descent update rule
                this.w1 += this.learningRate * error * x1;
                this.w2 += this.learningRate * error * x2;
            }
            if (i % 500 === 0) {
                console.log(`Epoch ${i} | Mean Absolute Error: ${(totalError / data.length).toFixed(4)}`);
            }
        }
        console.log(`Training complete. Learned Weights -> w1: ${this.w1.toFixed(2)}, w2: ${this.w2.toFixed(2)}`);
        this.save();
    }

    save() {
        fs.writeFileSync(this.modelPath, JSON.stringify({ w1: this.w1, w2: this.w2 }));
        console.log(`Model weights saved to ${this.modelPath}`);
    }

    load() {
        if (fs.existsSync(this.modelPath)) {
            const data = JSON.parse(fs.readFileSync(this.modelPath));
            this.w1 = data.w1;
            this.w2 = data.w2;
            return true;
        }
        return false;
    }
}

// If run directly, generate synthetic data and train the model
if (require.main === module) {
    const data = [];
    // Generate 1000 synthetic examples based on the target formula
    for (let i = 0; i < 1000; i++) {
        let assigned = Math.floor(Math.random() * 50) + 1;
        let solved = Math.floor(Math.random() * (assigned + 1));
        let rejected = Math.floor(Math.random() * (solved + 1));

        let targetScore = ((solved / assigned) * 60) + (solved > 0 ? ((solved - rejected) / solved) * 40 : 0);
        
        data.push({ assigned, solved, rejected, target: targetScore });
    }

    const model = new EfficiencyModel();
    model.train(data, 3000);
    
    // Test the model
    let testAssigned = 20;
    let testSolved = 15;
    let testRejected = 2;
    let expected = ((testSolved / testAssigned) * 60) + (((testSolved - testRejected) / testSolved) * 40);
    let predicted = model.predict(testAssigned, testSolved, testRejected);
    console.log(`\nTest Case: Assigned=${testAssigned}, Solved=${testSolved}, Rejected=${testRejected}`);
    console.log(`Expected Score: ${expected.toFixed(2)}`);
    console.log(`Predicted Score: ${predicted.toFixed(2)}`);
}

module.exports = EfficiencyModel;
