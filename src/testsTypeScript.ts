function isValid(s: string): boolean {

    /*
    const stack: string[] = []; // Initialize an empty stack with type array of strings
    const nmap: { [key: string]: string } = { // Define a mapping for opening and closing brackets
        '(': ')',
        '{': '}',
        '[': ']'
    };
    const map: { [key: string]: string } = { // Define a mapping for opening and closing brackets
        '(': ')'  
    };
    for (let i = 0; i < s.length; i++) { // Iterate through each character in the string
        const char = s[i];
        if (map[char]) { // If the character is an opening bracket
            stack.push(map[char]); // Push the corresponding closing bracket onto the stack
        } else if (Object.values(nmap).includes(char)) { // See if the Object values that is on the map includes the character (i.e., if it's a closing bracket)
            if (stack.pop() !== char) { // Pop from the stack and check if it matches the current closing bracket
                return false; // If it doesn't match, return false
            }
        }
    }
    return stack.length === 0; // If the stack is empty at the end, return true; otherwise, return false
    */
    const start = '(';
    const end = ')';

    let output = false;

    for (let i = 0; i < s.length; i++) {
        if (s[i] === start) {
            if (output) {
                return false;
            }
           output = true;
        }
        if (s[i] === end) {
           return output;
        }
    }
    return false;


};

console.log(isValid("(123)()")); // true
console.log(isValid("((123))"));