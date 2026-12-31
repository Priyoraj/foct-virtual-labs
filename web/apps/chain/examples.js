// Example contracts of the Blockchain lab: { title, try: what to do with it, files }. START is the first program of a new student.
export const EXAMPLES = [
  {
    title: "First contract: store a number",
    try: "Deploy Storage, then call set with a number. number() shows it by itself.",
    files: {
      "Storage.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// Keeps one number on the chain, for everybody to read.
contract Storage {
    uint256 public number;          // a public variable has a function of its name

    function set(uint256 newNumber) public {
        number = newNumber;         // costs gas: it changes the chain
    }

    function double() public view returns (uint256) {
        return number * 2;          // free: it only reads
    }
}
`,
    },
  },
  {
    title: "Counter with an event and an owner",
    try: "Try reset from Account 1 (the owner), then choose Account 2 and try it again: it fails and tells why.",
    files: {
      "Counter.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Counter {
    uint256 public count;
    address public owner;

    event Changed(address indexed by, uint256 newCount);

    modifier onlyOwner() {
        require(msg.sender == owner, "only the owner may do this");
        _;                          // here the function itself runs
    }

    constructor() {
        owner = msg.sender;         // the account that deploys
    }

    function increment() public {
        count += 1;
        emit Changed(msg.sender, count);
    }

    function decrement() public {
        count -= 1;                 // below 0 the transaction fails by itself
        emit Changed(msg.sender, count);
    }

    function reset() public onlyOwner {
        count = 0;
        emit Changed(msg.sender, 0);
    }
}
`,
    },
  },
  {
    title: "Structs and mappings: student records",
    try: "Deploy, then add: 101, Asha, 87. student with 101 shows the record; average works out the mean.",
    files: {
      "Students.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Students {
    struct Student {
        string name;
        uint8 marks;
        bool exists;
    }

    mapping(uint256 => Student) private records;   // roll number -> record
    uint256[] public rolls;

    event Added(uint256 indexed roll, string name, uint8 marks);

    function add(uint256 roll, string memory name, uint8 marks) public {
        require(!records[roll].exists, "this roll number is taken");
        require(marks <= 100, "marks are 0 to 100");
        records[roll] = Student(name, marks, true);
        rolls.push(roll);
        emit Added(roll, name, marks);
    }

    function student(uint256 roll) public view returns (string memory name, uint8 marks, string memory grade) {
        Student storage s = records[roll];
        require(s.exists, "no such student");
        return (s.name, s.marks, gradeOf(s.marks));
    }

    function average() public view returns (uint256) {
        require(rolls.length > 0, "no students yet");
        uint256 sum = 0;
        for (uint256 i = 0; i < rolls.length; i++) {
            sum += records[rolls[i]].marks;
        }
        return sum / rolls.length;
    }

    function gradeOf(uint8 marks) internal pure returns (string memory) {
        if (marks >= 80) return "A";
        if (marks >= 60) return "B";
        if (marks >= 40) return "C";
        return "F";
    }
}
`,
    },
  },
  {
    title: "Ether: a bank with deposits",
    try: "Set Value to 2 ether, press deposit. Then set Value to 0 and withdraw 1 ether: write  1 ether  as the amount.",
    files: {
      "Bank.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Bank {
    mapping(address => uint256) public balances;

    event Deposit(address indexed from, uint256 amount);
    event Withdrawal(address indexed to, uint256 amount);

    /// The Ether of Value goes along with the call.
    function deposit() public payable {
        require(msg.value > 0, "send some Ether: set Value");
        balances[msg.sender] += msg.value;
        emit Deposit(msg.sender, msg.value);
    }

    function withdraw(uint256 amount) public {
        require(balances[msg.sender] >= amount, "not enough on your account");
        balances[msg.sender] -= amount;                      // first the books ...
        (bool ok, ) = msg.sender.call{value: amount}("");    // ... then the money
        require(ok, "the transfer failed");
        emit Withdrawal(msg.sender, amount);
    }

    function myBalance() public view returns (uint256) {
        return balances[msg.sender];
    }

    /// Ether that is sent without calling a function
    receive() external payable {
        balances[msg.sender] += msg.value;
    }
}
`,
    },
  },
  {
    title: "ERC-20 token, written by hand",
    try: "Deploy with a supply of 1000. Transfer some to the address of Account 2 (copy it in the panel Chain).",
    files: {
      "MyToken.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// The functions and events that every token has (standard ERC-20)
contract MyToken {
    string public name = "FoCT Token";
    string public symbol = "FOCT";
    uint8 public decimals = 18;
    uint256 public totalSupply;

    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    constructor(uint256 supply) {
        totalSupply = supply * 10 ** decimals;
        balanceOf[msg.sender] = totalSupply;
        emit Transfer(address(0), msg.sender, totalSupply);
    }

    function transfer(address to, uint256 value) public returns (bool) {
        move(msg.sender, to, value);
        return true;
    }

    /// Allows another account to spend some of my tokens
    function approve(address spender, uint256 value) public returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) public returns (bool) {
        require(allowance[from][msg.sender] >= value, "not allowed");
        allowance[from][msg.sender] -= value;
        move(from, to, value);
        return true;
    }

    function move(address from, address to, uint256 value) internal {
        require(to != address(0), "no address");
        require(balanceOf[from] >= value, "not enough tokens");
        balanceOf[from] -= value;
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }
}
`,
    },
  },
  {
    title: "ERC-20 token with OpenZeppelin",
    try: "The library is in the lab, no internet needed. mint works for the owner only.",
    files: {
      "CollegeCoin.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

contract CollegeCoin is ERC20, Ownable {
    constructor() ERC20("College Coin", "COL") Ownable(msg.sender) {
        _mint(msg.sender, 1000 * 10 ** decimals());
    }

    function mint(address to, uint256 amount) public onlyOwner {
        _mint(to, amount);
    }

    function burn(uint256 amount) public {
        _burn(msg.sender, amount);
    }
}
`,
    },
  },
  {
    title: "NFT: certificates as tokens (ERC-721)",
    try: "Issue a certificate to the address of an account, then look at ownerOf(1) and tokenURI(1).",
    files: {
      "Certificates.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/// Each token is one certificate: it has a number, an owner and a text.
contract Certificates is ERC721URIStorage, Ownable {
    uint256 public issued;

    constructor() ERC721("Course Certificate", "CERT") Ownable(msg.sender) {}

    function issue(address student, string memory about) public onlyOwner returns (uint256) {
        issued += 1;
        _safeMint(student, issued);
        _setTokenURI(issued, about);
        return issued;
    }
}
`,
    },
  },
  {
    title: "Voting: a ballot",
    try: "Deploy with [\"Asha\", \"Ravi\", \"Meena\"]. Vote with several accounts; each has one vote. leader() shows who is in front.",
    files: {
      "Ballot.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Ballot {
    struct Candidate {
        string name;
        uint256 votes;
    }

    address public chairperson;
    bool public open = true;
    Candidate[] public candidates;
    mapping(address => bool) public hasVoted;

    event Voted(address indexed voter, uint256 candidate);

    constructor(string[] memory names) {
        require(names.length >= 2, "two candidates or more, please");
        chairperson = msg.sender;
        for (uint256 i = 0; i < names.length; i++) {
            candidates.push(Candidate(names[i], 0));
        }
    }

    function vote(uint256 number) public {
        require(open, "the election is over");
        require(!hasVoted[msg.sender], "you have voted already");
        require(number < candidates.length, "no such candidate");
        hasVoted[msg.sender] = true;
        candidates[number].votes += 1;
        emit Voted(msg.sender, number);
    }

    function close() public {
        require(msg.sender == chairperson, "only the chairperson");
        open = false;
    }

    function leader() public view returns (string memory name, uint256 votes) {
        uint256 best = 0;
        for (uint256 i = 1; i < candidates.length; i++) {
            if (candidates[i].votes > candidates[best].votes) best = i;
        }
        return (candidates[best].name, candidates[best].votes);
    }
}
`,
    },
  },
  {
    title: "Auction with a deadline",
    try: "Deploy with 60 (minutes). Bid with Value from different accounts. Put the clock forward 1 hour in the panel Chain, then finish.",
    files: {
      "Auction.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Auction {
    address payable public seller;
    uint256 public endTime;
    address public highestBidder;
    uint256 public highestBid;
    bool public finished;

    mapping(address => uint256) public toReturn;     // money of those who were outbid

    event NewBid(address indexed bidder, uint256 amount);
    event Sold(address indexed winner, uint256 amount);

    error TooLow(uint256 sent, uint256 highest);

    constructor(uint256 minutesOpen) {
        seller = payable(msg.sender);
        endTime = block.timestamp + minutesOpen * 1 minutes;
    }

    function bid() public payable {
        require(block.timestamp < endTime, "the auction is over");
        if (msg.value <= highestBid) revert TooLow(msg.value, highestBid);
        if (highestBidder != address(0)) toReturn[highestBidder] += highestBid;
        highestBidder = msg.sender;
        highestBid = msg.value;
        emit NewBid(msg.sender, msg.value);
    }

    /// Whoever was outbid takes the money back (the contract does not send it by itself).
    function takeBack() public {
        uint256 amount = toReturn[msg.sender];
        require(amount > 0, "nothing to take back");
        toReturn[msg.sender] = 0;
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok);
    }

    function finish() public {
        require(block.timestamp >= endTime, "not yet: put the clock forward");
        require(!finished, "finished already");
        finished = true;
        emit Sold(highestBidder, highestBid);
        (bool ok, ) = seller.call{value: highestBid}("");
        require(ok);
    }

    function secondsLeft() public view returns (uint256) {
        return block.timestamp >= endTime ? 0 : endTime - block.timestamp;
    }
}
`,
    },
  },
  {
    title: "Crowdfunding: money back if the goal is missed",
    try: "Deploy with a goal of  5 ether  and 7 days. Give with several accounts, then put the clock forward 1 week.",
    files: {
      "Crowdfund.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Crowdfund {
    address payable public creator;
    uint256 public goal;
    uint256 public deadline;
    uint256 public collected;
    bool public paidOut;
    mapping(address => uint256) public given;

    event Gift(address indexed from, uint256 amount);

    constructor(uint256 goalInWei, uint256 numberOfDays) {
        creator = payable(msg.sender);
        goal = goalInWei;
        deadline = block.timestamp + numberOfDays * 1 days;
    }

    function give() public payable {
        require(block.timestamp < deadline, "too late");
        given[msg.sender] += msg.value;
        collected += msg.value;
        emit Gift(msg.sender, msg.value);
    }

    function collect() public {
        require(msg.sender == creator, "only the creator");
        require(block.timestamp >= deadline, "wait for the deadline");
        require(collected >= goal, "the goal was not reached");
        require(!paidOut, "paid out already");
        paidOut = true;
        (bool ok, ) = creator.call{value: collected}("");
        require(ok);
    }

    function refund() public {
        require(block.timestamp >= deadline, "wait for the deadline");
        require(collected < goal, "the goal was reached: no refund");
        uint256 amount = given[msg.sender];
        require(amount > 0, "you gave nothing");
        given[msg.sender] = 0;
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok);
    }
}
`,
    },
  },
  {
    title: "Escrow: buyer, seller and a judge",
    try: "Account 1 is the buyer: deploy with the addresses of Account 2 (seller) and Account 3 (judge), and Value 1 ether.",
    files: {
      "Escrow.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Escrow {
    enum State { Waiting, Delivered, Paid, Refunded }

    address public buyer;
    address payable public seller;
    address public judge;
    uint256 public price;
    State public state;                              // 0 waiting, 1 delivered, 2 paid, 3 refunded

    constructor(address payable seller_, address judge_) payable {
        require(msg.value > 0, "put the price into Value");
        buyer = msg.sender;
        seller = seller_;
        judge = judge_;
        price = msg.value;
    }

    modifier only(address who) {
        require(msg.sender == who, "this is not your part");
        _;
    }

    function delivered() public only(seller) {
        require(state == State.Waiting);
        state = State.Delivered;
    }

    function confirm() public only(buyer) {
        require(state == State.Delivered, "nothing was delivered yet");
        pay(seller, State.Paid);
    }

    /// If the two do not agree, the judge decides.
    function decide(bool sellerIsRight) public only(judge) {
        require(state == State.Waiting || state == State.Delivered, "it is over");
        if (sellerIsRight) pay(seller, State.Paid);
        else pay(payable(buyer), State.Refunded);
    }

    function pay(address payable to, State next) internal {
        state = next;
        (bool ok, ) = to.call{value: price}("");
        require(ok);
    }
}
`,
    },
  },
  {
    title: "Inheritance and interfaces: shapes",
    try: "Deploy Square, Circle and then Total; give Total.sum the list of their addresses: [0x…, 0x…]",
    files: {
      "Shapes.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

interface IShape {
    function area() external view returns (uint256);
    function name() external view returns (string memory);
}

abstract contract Shape is IShape {
    string private label;

    constructor(string memory label_) {
        label = label_;
    }

    function name() public view override returns (string memory) {
        return label;
    }
}

contract Square is Shape("square") {
    uint256 public side;

    constructor(uint256 side_) {
        side = side_;
    }

    function area() public view override returns (uint256) {
        return side * side;
    }
}

contract Circle is Shape("circle") {
    uint256 public radius;

    constructor(uint256 radius_) {
        radius = radius_;
    }

    function area() public view override returns (uint256) {
        return radius * radius * 314159 / 100000;     // there are no fractions
    }
}

/// Calls other contracts through the interface
contract Total {
    function sum(IShape[] memory shapes) public view returns (uint256 total) {
        for (uint256 i = 0; i < shapes.length; i++) {
            total += shapes[i].area();
        }
    }
}
`,
    },
  },
  {
    title: "Several files: a shop that takes tokens",
    try: "Compile Shop.sol. Deploy ShopToken, then Shop with its address; approve the shop for 50, then buy 2.",
    files: {
      "Shop.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "./ShopToken.sol";           // the other tab

contract Shop {
    ShopToken public token;
    uint256 public price = 25;
    mapping(address => uint256) public bought;

    constructor(ShopToken token_) {
        token = token_;
    }

    function buy(uint256 pieces) public {
        // works only if the customer has called approve before
        token.transferFrom(msg.sender, address(this), pieces * price);
        bought[msg.sender] += pieces;
    }
}
`,
      "ShopToken.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract ShopToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    constructor() {
        balanceOf[msg.sender] = 1000;
    }

    function approve(address spender, uint256 value) public {
        allowance[msg.sender][spender] = value;
    }

    function transferFrom(address from, address to, uint256 value) public {
        require(allowance[from][msg.sender] >= value, "call approve first");
        allowance[from][msg.sender] -= value;
        balanceOf[from] -= value;
        balanceOf[to] += value;
    }
}
`,
    },
  },
  {
    title: "Security: the reentrancy attack",
    try: "Deploy UnsafeBank, deposit 5 ether as Account 2. As Account 1 deploy Thief with the bank's address, then attack with Value 1 ether.",
    files: {
      "Attack.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// The mistake: it sends the money first and changes the books afterwards.
/// In 2016 the same mistake cost "The DAO" 60 million dollars.
contract UnsafeBank {
    mapping(address => uint256) public balances;

    function deposit() public payable {
        balances[msg.sender] += msg.value;
    }

    function withdraw() public {
        uint256 amount = balances[msg.sender];
        require(amount > 0, "nothing here");
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok);
        balances[msg.sender] = 0;                    // too late!
    }

    function money() public view returns (uint256) {
        return address(this).balance;
    }
}

contract Thief {
    UnsafeBank public bank;
    address payable public owner;

    constructor(UnsafeBank bank_) {
        bank = bank_;
        owner = payable(msg.sender);
    }

    function attack() public payable {
        bank.deposit{value: msg.value}();
        bank.withdraw();
        (bool ok, ) = owner.call{value: address(this).balance}("");
        require(ok);
    }

    /// Runs when the bank sends Ether: calls withdraw again before the bank has changed its books.
    receive() external payable {
        if (address(bank).balance >= msg.value) bank.withdraw();
    }
}

/// The cure: books first, then money.
contract SafeBank {
    mapping(address => uint256) public balances;

    function deposit() public payable {
        balances[msg.sender] += msg.value;
    }

    function withdraw() public {
        uint256 amount = balances[msg.sender];
        require(amount > 0, "nothing here");
        balances[msg.sender] = 0;
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok);
    }
}
`,
    },
  },
  {
    title: "Signatures: who wrote this message?",
    try: "In the panel Chain press Sign… at an account. Paste its message, v, r and s into signer: it returns the address.",
    files: {
      "Verify.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Verify {
    /// What wallets sign: the hash of the message with a fixed text in front
    function hashOf(string memory message) public pure returns (bytes32) {
        bytes32 inner = keccak256(bytes(message));
        return keccak256(abi.encodePacked("\\x19Ethereum Signed Message:\\n32", inner));
    }

    /// The account whose key made the signature
    function signer(string memory message, uint8 v, bytes32 r, bytes32 s) public pure returns (address) {
        return ecrecover(hashOf(message), v, r, s);
    }
}
`,
    },
  },
  {
    title: "Lottery (and why its luck is not safe)",
    try: "Buy tickets with Value 1 ether from three accounts, then draw as Account 1.",
    files: {
      "Lottery.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Lottery {
    address public manager;
    address payable[] public players;
    address public lastWinner;

    event Winner(address indexed winner, uint256 prize);

    constructor() {
        manager = msg.sender;
    }

    function buyTicket() public payable {
        require(msg.value == 1 ether, "a ticket costs exactly 1 ether");
        players.push(payable(msg.sender));
    }

    /// Everything here is public: whoever makes the block can work out the result before.
    /// Real lotteries take a random number from an oracle (Chainlink VRF).
    function draw() public {
        require(msg.sender == manager, "only the manager");
        require(players.length >= 3, "three players or more");
        uint256 number = uint256(keccak256(abi.encodePacked(block.prevrandao, block.timestamp, players.length)));
        address payable winner = players[number % players.length];
        uint256 prize = address(this).balance;
        delete players;
        lastWinner = winner;
        emit Winner(winner, prize);
        (bool ok, ) = winner.call{value: prize}("");
        require(ok);
    }

    function count() public view returns (uint256) {
        return players.length;
    }
}
`,
    },
  },
  {
    title: "Gas: the same work at different prices",
    try: "Call both loops with 50 and compare the gas in the list below. Then read the storage slots in the panel Compiled.",
    files: {
      "Gas.sol": `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract Gas {
    uint256 public total;

    /// Writes to the storage in every round
    function expensive(uint256 n) public {
        total = 0;
        for (uint256 i = 1; i <= n; i++) {
            total += i;
        }
    }

    /// Counts in memory and writes once
    function cheap(uint256 n) public {
        uint256 sum = 0;
        for (uint256 i = 1; i <= n; i++) {
            sum += i;
        }
        total = sum;
    }

    /// Needs no loop at all
    function clever(uint256 n) public {
        total = n * (n + 1) / 2;
    }
}
`,
    },
  },
];

export const START = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

/// Keeps one number on the chain, for everybody to read.
contract Storage {
    uint256 public number;          // a public variable has a function of its name

    function set(uint256 newNumber) public {
        number = newNumber;         // costs gas: it changes the chain
    }

    function double() public view returns (uint256) {
        return number * 2;          // free: it only reads
    }
}
`;
