// Examples of the Web Programming lab: { title: { files: { name: text } } }. The word before the colon is the group in the menu.
export const EXAMPLES = {
  "HTML: my first page": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>My first page</title>
</head>
<body>
  <h1>Hello, World!</h1>
  <p>This is a <b>paragraph</b> with <i>emphasis</i> and a <a href="about.html">link to another page</a>.</p>

  <h2>Things to learn</h2>
  <ul>
    <li>HTML for the content</li>
    <li>CSS for the looks</li>
    <li>JavaScript for the behaviour</li>
  </ul>

  <h2>Steps</h2>
  <ol>
    <li>Change something on the left.</li>
    <li>Look at the page on the right.</li>
  </ol>

  <h2>A picture</h2>
  <img src="mountains.svg" alt="Mountains at sunrise" width="300">
  <hr>
  <p>&copy; 2027 My University</p>
</body>
</html>
`,
    "about.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>About</title>
</head>
<body>
  <h1>About this site</h1>
  <p>A site is a set of pages with links between them.</p>
  <p><a href="index.html">Back to the first page</a></p>
</body>
</html>
`,
  } },

  "HTML: a timetable (tables)": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Timetable</title>
</head>
<body>
  <table border="1" cellpadding="8" cellspacing="0">
    <caption><b>CSE, 5th semester</b></caption>
    <thead>
      <tr><th>Day</th><th>9:00</th><th>10:00</th><th>11:00</th><th>12:00</th></tr>
    </thead>
    <tbody>
      <tr>
        <th>Monday</th>
        <td>DBMS</td>
        <td colspan="2" align="center" bgcolor="#ffe9b3">Web lab (2 hours)</td>   <!-- over two columns -->
        <td rowspan="3" bgcolor="#d8f3dc">Library</td>                             <!-- over three rows -->
      </tr>
      <tr><th>Tuesday</th><td>Networks</td><td>DBMS</td><td>Compilers</td></tr>
      <tr><th>Wednesday</th><td>Compilers</td><td>Networks</td><td>DBMS</td></tr>
    </tbody>
    <tfoot>
      <tr><td colspan="5"><small>Classes start on time.</small></td></tr>
    </tfoot>
  </table>
</body>
</html>
`,
  } },

  "HTML: a registration form": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Registration</title>
  <style>
    form { max-width: 420px; font-family: sans-serif; }
    label { display: block; margin: 10px 0 4px; }
    input, select, textarea { width: 100%; padding: 6px; box-sizing: border-box; }
    input[type=radio], input[type=checkbox] { width: auto; }
    :invalid { border-color: #e08080; }
  </style>
</head>
<body>
  <h1>Student registration</h1>
  <!-- The browser checks required, type, min, max and pattern by itself. -->
  <form action="thanks.html" method="get">
    <label for="name">Full name</label>
    <input id="name" name="name" required minlength="3">

    <label for="email">E-mail</label>
    <input id="email" name="email" type="email" required>

    <label for="phone">Phone (10 digits)</label>
    <input id="phone" name="phone" type="tel" pattern="[0-9]{10}">

    <label for="dob">Date of birth</label>
    <input id="dob" name="dob" type="date">

    <label for="dept">Department</label>
    <select id="dept" name="dept">
      <option value="">Choose one</option>
      <option>CSE</option><option>ECE</option><option>ME</option>
    </select>

    <label>Hostel</label>
    <input type="radio" id="h1" name="hostel" value="yes"> Yes
    <input type="radio" id="h2" name="hostel" value="no" checked> No

    <label for="about">About you</label>
    <textarea id="about" name="about" rows="3"></textarea>

    <p><input type="checkbox" id="ok" name="ok" required> I have read the rules</p>
    <button type="submit">Register</button> <button type="reset">Clear</button>
  </form>
</body>
</html>
`,
    "thanks.html": `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Thank you</title></head>
<body>
  <h1>Thank you!</h1>
  <p>With method="get" the form's values are in the address of this page:</p>
  <ul id="list"></ul>
  <script>
    for (const [name, value] of new URLSearchParams(location.search)) {
      const li = document.createElement("li");
      li.textContent = name + " = " + value;
      document.getElementById("list").append(li);
    }
  </script>
  <p><a href="index.html">Back</a></p>
</body>
</html>
`,
  } },

  "CSS: selectors, colours, box model": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>CSS basics</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <h1>Styles come from style.css</h1>
  <p>A normal paragraph.</p>
  <p class="note">A paragraph with class="note".</p>
  <p id="special">The one with id="special".</p>
  <div class="box">margin, border, padding, content</div>
  <ul class="menu">
    <li><a href="#">Home</a></li><li><a href="#">Courses</a></li><li><a href="#">Contact</a></li>
  </ul>
  <button>Move the mouse over me</button>
</body>
</html>
`,
    "style.css": `/* element, class and id selectors */
body    { font-family: Verdana, sans-serif; line-height: 1.5; margin: 24px; }
h1      { color: rgb(30, 60, 140); border-bottom: 3px solid orange; }
.note   { background: #fff6d6; border-left: 5px solid gold; padding: 8px 12px; }
#special { color: crimson; font-weight: bold; }

/* the box model: content, padding, border, margin */
.box {
  width: 260px;
  padding: 20px;
  border: 10px solid steelblue;
  margin: 30px;
  background: lightcyan;
}

/* a list as a menu */
.menu { list-style: none; padding: 0; }
.menu li { display: inline-block; }
.menu a { display: block; padding: 8px 16px; color: white; background: #1f4e79; text-decoration: none; }
.menu a:hover { background: orange; }                    /* under the mouse */

button { padding: 10px 18px; border: 0; border-radius: 8px; background: seagreen; color: white; transition: all .3s; }
button:hover { transform: scale(1.1); background: darkgreen; }
`,
  } },

  "CSS: responsive page (flexbox and grid)": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Travel</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <!-- Choose "Phone 375" above the page: the layout changes. -->
  <header>
    <strong>Travel North-East</strong>
    <nav><a href="#">Places</a><a href="#">Food</a><a href="#">Contact</a></nav>
  </header>
  <main>
    <article><img src="mountains.svg" alt=""><h2>Tawang</h2><p>Monasteries and snow.</p></article>
    <article><img src="forest.svg" alt=""><h2>Kaziranga</h2><p>Home of the one-horned rhino.</p></article>
    <article><img src="sea.svg" alt=""><h2>Majuli</h2><p>The largest river island.</p></article>
    <article><img src="city.svg" alt=""><h2>Guwahati</h2><p>The gateway to the region.</p></article>
  </main>
  <footer>Made with flexbox and grid</footer>
</body>
</html>
`,
    "style.css": `* { box-sizing: border-box; }
body { margin: 0; font-family: sans-serif; background: #f3f6fa; }

header {                                   /* flexbox: things in a row */
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 14px 24px;
  background: #143d59;
  color: white;
}
nav { display: flex; gap: 18px; }
nav a { color: #f4b41a; text-decoration: none; }

main {                                     /* grid: as many columns as fit */
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 18px;
  padding: 24px;
}
article { background: white; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px #0002; }
article img { width: 100%; display: block; }
article h2, article p { margin: 10px 14px; }

footer { text-align: center; padding: 16px; color: #567; }

@media (max-width: 500px) {                /* on a phone */
  header { flex-direction: column; gap: 8px; }
  main { padding: 12px; }
}
`,
  } },

  "JavaScript: events and a to-do list": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>To do</title>
  <style>
    body { font-family: sans-serif; max-width: 420px; margin: 30px auto; }
    form { display: flex; gap: 8px; }
    input { flex: 1; padding: 8px; }
    li { padding: 8px 0; cursor: pointer; }
    li.done { text-decoration: line-through; color: gray; }
    li button { float: right; }
  </style>
</head>
<body>
  <h1>To do</h1>
  <form id="form"><input id="text" placeholder="What is next?" autofocus><button>Add</button></form>
  <ul id="list"></ul>
  <p id="count"></p>
  <script src="todo.js"></script>
</body>
</html>
`,
    "todo.js": `// The list is kept in localStorage: it is still there after a reload.
let items = JSON.parse(localStorage.getItem("todo") || "[]");

const list = document.getElementById("list");
const text = document.getElementById("text");

function draw() {
  list.innerHTML = "";
  items.forEach((item, i) => {
    const li = document.createElement("li");
    li.textContent = item.text;
    li.className = item.done ? "done" : "";
    li.addEventListener("click", () => { item.done = !item.done; save(); });

    const remove = document.createElement("button");
    remove.textContent = "x";
    remove.addEventListener("click", (event) => {
      event.stopPropagation();              // or the click reaches the li as well
      items.splice(i, 1);
      save();
    });
    li.append(remove);
    list.append(li);
  });
  document.getElementById("count").textContent = items.filter((x) => !x.done).length + " left";
}

function save() {
  localStorage.setItem("todo", JSON.stringify(items));
  draw();
}

document.getElementById("form").addEventListener("submit", (event) => {
  event.preventDefault();                   // no new page
  if (text.value.trim() === "") return;
  items.push({ text: text.value.trim(), done: false });
  text.value = "";
  save();
});

draw();
`,
  } },

  "JavaScript: form validation": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Sign up</title>
  <style>
    body { font-family: sans-serif; max-width: 360px; margin: 30px auto; }
    label { display: block; margin-top: 12px; }
    input { width: 100%; padding: 8px; box-sizing: border-box; border: 2px solid #ccc; }
    input.bad { border-color: crimson; }
    input.good { border-color: seagreen; }
    small { color: crimson; display: block; min-height: 1.2em; }
  </style>
</head>
<body>
  <h1>Sign up</h1>
  <form id="form" novalidate>
    <label>Name <input id="name"><small></small></label>
    <label>E-mail <input id="email"><small></small></label>
    <label>Phone <input id="phone"><small></small></label>
    <label>Password <input id="pass" type="password"><small></small></label>
    <label>Password again <input id="again" type="password"><small></small></label>
    <button>Sign up</button>
  </form>
  <p id="message"></p>
  <script src="validate.js"></script>
</body>
</html>
`,
    "validate.js": `const $ = (id) => document.getElementById(id);

// for every field: a function that returns a problem, or "" when all is well
const rules = {
  name:  (v) => v.trim().length >= 3 ? "" : "At least 3 letters",
  email: (v) => /^[^\\s@]+@[^\\s@]+\\.[a-z]{2,}$/i.test(v) ? "" : "Not an e-mail address",
  phone: (v) => /^[6-9]\\d{9}$/.test(v) ? "" : "10 digits, starting with 6 to 9",
  pass:  (v) => v.length < 8 ? "At least 8 characters"
              : !/[A-Z]/.test(v) ? "One capital letter, please"
              : !/\\d/.test(v) ? "One digit, please" : "",
  again: (v) => v !== "" && v === $("pass").value ? "" : "The passwords differ",
};

function check(id) {
  const input = $(id), problem = rules[id](input.value);
  input.className = problem ? "bad" : "good";
  input.nextElementSibling.textContent = problem;
  return problem === "";
}

for (const id of Object.keys(rules)) $(id).addEventListener("blur", () => check(id));

$("form").addEventListener("submit", (event) => {
  event.preventDefault();
  const ok = Object.keys(rules).map(check).every(Boolean);      // check all, not only up to the first mistake
  $("message").textContent = ok ? "Welcome, " + $("name").value + "!" : "Please correct the red fields.";
});
`,
  } },

  "JavaScript: calculator": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Calculator</title>
  <style>
    #calc { width: 240px; margin: 30px auto; padding: 14px; background: #2b2d42; border-radius: 14px; }
    #screen { width: 100%; box-sizing: border-box; font: 26px monospace; text-align: right; padding: 8px; margin-bottom: 10px; border: 0; border-radius: 6px; }
    #keys { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
    #keys button { font-size: 18px; padding: 12px 0; border: 0; border-radius: 8px; cursor: pointer; }
    .op { background: #f4a261; }
    .eq { background: #2a9d8f; color: white; }
  </style>
</head>
<body>
  <div id="calc">
    <input id="screen" readonly value="0">
    <div id="keys"></div>
  </div>
  <script src="calculator.js"></script>
</body>
</html>
`,
    "calculator.js": `const screen = document.getElementById("screen");
const keys = document.getElementById("keys");
let first = null, op = null, fresh = true;        // fresh: the next digit starts a new number

for (const k of ["7","8","9","/", "4","5","6","*", "1","2","3","-", "0",".","C","+", "="]) {
  const b = document.createElement("button");
  b.textContent = k;
  if ("+-*/".includes(k)) b.className = "op";
  if (k === "=") { b.className = "eq"; b.style.gridColumn = "span 4"; }
  b.onclick = () => press(k);
  keys.append(b);
}

function calculate(a, b, op) {
  switch (op) {
    case "+": return a + b;
    case "-": return a - b;
    case "*": return a * b;
    case "/": return b === 0 ? NaN : a / b;
  }
}

function press(k) {
  if (/[0-9.]/.test(k)) {
    if (fresh) { screen.value = k === "." ? "0." : k; fresh = false; }
    else if (k !== "." || !screen.value.includes(".")) screen.value += k;
  } else if (k === "C") {
    screen.value = "0"; first = op = null; fresh = true;
  } else {
    const number = parseFloat(screen.value);
    if (op && !fresh) {
      first = calculate(first, number, op);
      screen.value = Number.isNaN(first) ? "Error" : +first.toFixed(10);
    } else first = number;
    op = k === "=" ? null : k;
    fresh = true;
  }
}

document.addEventListener("keydown", (e) => {     // the keyboard works too
  const k = e.key === "Enter" ? "=" : e.key === "Escape" ? "C" : e.key;
  if (/^[0-9.+\\-*/=C]$/.test(k)) { e.preventDefault(); press(k); }
});
`,
  } },

  "JavaScript: clock and slide show (timers)": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Timers</title>
  <style>
    body { font-family: sans-serif; text-align: center; }
    #clock { font: bold 48px monospace; margin: 16px; }
    #photo { width: 90%; max-width: 480px; border-radius: 12px; }
    #dots span { cursor: pointer; font-size: 28px; color: #bbb; }
    #dots span.on { color: tomato; }
  </style>
</head>
<body>
  <div id="clock"></div>
  <img id="photo" alt="">
  <div id="dots"></div>
  <button id="stop">Pause</button>
  <script src="timers.js"></script>
</body>
</html>
`,
    "timers.js": `// ---- a clock: every second
function tick() {
  document.getElementById("clock").textContent = new Date().toLocaleTimeString("en-GB");
}
tick();
setInterval(tick, 1000);

// ---- a slide show: every two seconds
const photos = ["mountains.svg", "sea.svg", "forest.svg", "city.svg", "flower.svg"];
const photo = document.getElementById("photo"), dots = document.getElementById("dots");
let now = 0, timer = null;

photos.forEach((_, i) => {
  const dot = document.createElement("span");
  dot.textContent = "\\u2022";
  dot.onclick = () => show(i);
  dots.append(dot);
});

function show(i) {
  now = (i + photos.length) % photos.length;
  photo.src = photos[now];
  [...dots.children].forEach((d, k) => d.classList.toggle("on", k === now));
}

function start() { timer = setInterval(() => show(now + 1), 2000); }

document.getElementById("stop").onclick = (e) => {
  if (timer) { clearInterval(timer); timer = null; e.target.textContent = "Go on"; }
  else { start(); e.target.textContent = "Pause"; }
};

show(0);
start();
`,
  } },

  "JavaScript: fetch and JSON (AJAX)": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Fetch</title>
  <style>table { border-collapse: collapse; } td, th { border: 1px solid #999; padding: 6px 12px; } body { font-family: sans-serif; }</style>
</head>
<body>
  <h1>Students</h1>
  <button id="load">Load the students</button>
  <button id="xhr">The old way (XMLHttpRequest)</button>
  <p id="info"></p>
  <table id="table"></table>
  <script src="load.js"></script>
</body>
</html>
`,
    "load.js": `const info = document.getElementById("info");

function show(students) {
  let html = "<tr><th>Roll</th><th>Name</th><th>CGPA</th></tr>";
  for (const s of students) html += \`<tr><td>\${s.roll}</td><td>\${s.name}</td><td>\${s.cgpa.toFixed(1)}</td></tr>\`;
  document.getElementById("table").innerHTML = html;
  const best = students.reduce((a, b) => (b.cgpa > a.cgpa ? b : a));
  info.textContent = \`\${students.length} students. Best: \${best.name}\`;
}

// The page stays: only the table changes.
document.getElementById("load").addEventListener("click", async () => {
  info.textContent = "Loading...";
  try {
    const answer = await fetch("students.json");
    if (!answer.ok) throw new Error("HTTP " + answer.status);
    show(await answer.json());
  } catch (error) {
    info.textContent = "That did not work: " + error.message;
  }
});

document.getElementById("xhr").addEventListener("click", () => {
  const request = new XMLHttpRequest();
  request.open("GET", "students.json");
  request.onreadystatechange = () => {
    console.log("readyState", request.readyState);
    if (request.readyState === 4 && request.status === 200) show(JSON.parse(request.responseText));
  };
  request.send();
});
`,
    "students.json": `[
  { "roll": 1, "name": "Asha",  "cgpa": 8.4 },
  { "roll": 2, "name": "Rahul", "cgpa": 7.1 },
  { "roll": 3, "name": "Meena", "cgpa": 9.0 }
]
`,
  } },

  "JavaScript: drawing on a canvas": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Canvas</title>
  <style>canvas { border: 1px solid #888; background: #0b132b; display: block; margin: 20px auto; }</style>
</head>
<body>
  <canvas id="board" width="480" height="320"></canvas>
  <script>
    const canvas = document.getElementById("board"), g = canvas.getContext("2d");
    const balls = Array.from({ length: 12 }, (_, i) => ({
      x: 40 + Math.random() * 400, y: 40 + Math.random() * 240, r: 8 + Math.random() * 14,
      dx: Math.random() * 4 - 2, dy: Math.random() * 4 - 2, colour: \`hsl(\${i * 30}, 80%, 60%)\`,
    }));

    function frame() {
      g.clearRect(0, 0, canvas.width, canvas.height);
      for (const b of balls) {
        b.x += b.dx;
        b.y += b.dy;
        if (b.x < b.r || b.x > canvas.width - b.r) b.dx = -b.dx;        // bounce at the walls
        if (b.y < b.r || b.y > canvas.height - b.r) b.dy = -b.dy;
        g.beginPath();
        g.arc(b.x, b.y, b.r, 0, 2 * Math.PI);
        g.fillStyle = b.colour;
        g.fill();
      }
      requestAnimationFrame(frame);                                      // again for the next picture
    }
    frame();
  </script>
</body>
</html>
`,
  } },

  "Libraries: jQuery (hide, show, animate)": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>jQuery</title>
  <!-- the lab has jQuery: this works without the internet -->
  <script src="https://code.jquery.com/jquery-3.7.1.min.js"></script>
  <style>
    .panel { background: #cfe8ff; padding: 20px; margin: 10px 0; }
    .question { font-weight: bold; cursor: pointer; }
    .answer { display: none; padding-left: 20px; }
    #ball { width: 60px; height: 60px; border-radius: 50%; background: tomato; position: relative; }
  </style>
</head>
<body>
  <button id="hide">Hide</button> <button id="show">Show</button> <button id="slide">Slide</button> <button id="move">Animate</button>
  <div class="panel">This panel hides and shows.</div>
  <div id="ball"></div>

  <h2>Questions</h2>
  <p class="question">What is jQuery?</p><p class="answer">A library that makes work with the page shorter.</p>
  <p class="question">What does $ do?</p><p class="answer">$("p") finds all paragraphs, as document.querySelectorAll does.</p>

  <script>
    $(document).ready(function () {
      $("#hide").click(() => $(".panel").fadeOut(500));
      $("#show").click(() => $(".panel").fadeIn(500));
      $("#slide").click(() => $(".panel").slideToggle());
      $("#move").click(() => $("#ball").animate({ left: "250px" }, 700).animate({ left: "0px" }, 700));
      $(".question").click(function () {
        $(this).next(".answer").slideToggle();
        $(this).css("color", "darkblue");
      });
    });
  </script>
</body>
</html>
`,
  } },

  "Libraries: Bootstrap (cards, menu, dialog)": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Bootstrap</title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.8/dist/css/bootstrap.min.css" rel="stylesheet">
</head>
<body>
  <nav class="navbar navbar-expand-md navbar-dark bg-dark">
    <div class="container">
      <a class="navbar-brand" href="#">Book shop</a>
      <button class="navbar-toggler" data-bs-toggle="collapse" data-bs-target="#menu"><span class="navbar-toggler-icon"></span></button>
      <div class="collapse navbar-collapse" id="menu">
        <ul class="navbar-nav"><li class="nav-item"><a class="nav-link active" href="#">Home</a></li><li class="nav-item"><a class="nav-link" href="#">Offers</a></li></ul>
      </div>
    </div>
  </nav>

  <div class="container py-4">
    <div class="row g-3">
      <div class="col-sm-6 col-lg-4"><div class="card"><img src="forest.svg" class="card-img-top" alt=""><div class="card-body"><h5 class="card-title">The Forest</h5><p class="card-text">A story of trees.</p><button class="btn btn-primary" data-bs-toggle="modal" data-bs-target="#buy">Buy</button></div></div></div>
      <div class="col-sm-6 col-lg-4"><div class="card"><img src="sea.svg" class="card-img-top" alt=""><div class="card-body"><h5 class="card-title">The Sea</h5><p class="card-text">Waves and wind.</p><button class="btn btn-primary" data-bs-toggle="modal" data-bs-target="#buy">Buy</button></div></div></div>
      <div class="col-sm-6 col-lg-4"><div class="card"><img src="city.svg" class="card-img-top" alt=""><div class="card-body"><h5 class="card-title">The City</h5><p class="card-text">Lights at night.</p><button class="btn btn-outline-secondary" disabled>Sold out</button></div></div></div>
    </div>
    <div class="alert alert-success mt-4">Free delivery this week.</div>
  </div>

  <div class="modal fade" id="buy" tabindex="-1">
    <div class="modal-dialog"><div class="modal-content">
      <div class="modal-header"><h5 class="modal-title">Your order</h5><button class="btn-close" data-bs-dismiss="modal"></button></div>
      <div class="modal-body">The book is in your basket.</div>
      <div class="modal-footer"><button class="btn btn-success" data-bs-dismiss="modal">Good</button></div>
    </div></div>
  </div>
  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.8/dist/js/bootstrap.bundle.min.js"></script>
</body>
</html>
`,
  } },

  "PHP: variables, loops, arrays, functions": { files: {
    "index.php": `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>PHP basics</title></head>
<body>
<h1>PHP makes this page</h1>
<?php
// The server runs what stands between the marks; the browser gets only its output.
$name = "Asha";
$marks = ["Maths" => 78, "Physics" => 64, "Java" => 91];

echo "<p>Hello, $name! Today is " . date("l, d F Y") . ".</p>";

function grade(int $m): string {
    if ($m >= 80) return "A";
    if ($m >= 60) return "B";
    return "C";
}
?>
<table border="1" cellpadding="6">
  <tr><th>Subject</th><th>Marks</th><th>Grade</th></tr>
  <?php foreach ($marks as $subject => $m): ?>
  <tr><td><?= $subject ?></td><td><?= $m ?></td><td><?= grade($m) ?></td></tr>
  <?php endforeach; ?>
</table>
<?php
echo "<p>Average: " . round(array_sum($marks) / count($marks), 2) . "</p>";

echo "<h2>Multiplication table of 7</h2>";
for ($i = 1; $i <= 10; $i++) {
    echo "7 x $i = " . 7 * $i . "<br>";
}

arsort($marks);                              // sorts by the values, highest first
echo "<h2>Best first</h2><pre>";
print_r($marks);
echo "</pre>";
echo "<p>Words: " . str_word_count("PHP is a language for the web") . ", in capitals: " . strtoupper("php") . "</p>";
?>
</body>
</html>
`,
  } },

  "PHP: a form with GET and POST": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Forms</title></head>
<body>
  <h1>Interest (POST)</h1>
  <form action="interest.php" method="post">
    Amount: <input name="p" value="10000"><br><br>
    Rate in %: <input name="r" value="7.5"><br><br>
    Years: <input name="t" value="3"><br><br>
    <button>Calculate</button>
  </form>
  <h1>Search (GET)</h1>
  <form action="search.php"><input name="q" placeholder="a fruit"> <button>Search</button></form>
</body>
</html>
`,
    "interest.php": `<?php
// Never trust what comes from a form: check it first.
$p = filter_input(INPUT_POST, "p", FILTER_VALIDATE_FLOAT);
$r = filter_input(INPUT_POST, "r", FILTER_VALIDATE_FLOAT);
$t = filter_input(INPUT_POST, "t", FILTER_VALIDATE_FLOAT);

if ($p === false || $r === false || $t === false || $p === null) {
    echo "<p>Please type numbers only.</p>";
} else {
    $simple = $p * $r * $t / 100;
    $compound = $p * (1 + $r / 100) ** $t - $p;
    printf("<p>Simple interest: %.2f</p><p>Compound interest: %.2f</p>", $simple, $compound);
}
?>
<a href="index.html">Back</a>
`,
    "search.php": `<?php
$fruits = ["apple", "banana", "grapes", "guava", "mango", "orange", "papaya", "pineapple"];
$q = $_GET["q"] ?? "";
$found = array_filter($fruits, fn($f) => $q !== "" && str_contains($f, strtolower($q)));

// htmlspecialchars: what the user typed must not become HTML (XSS)
echo "<h1>Results for '" . htmlspecialchars($q) . "'</h1>";
echo $found ? "<ul><li>" . implode("</li><li>", $found) . "</li></ul>" : "<p>Nothing found.</p>";
?>
<a href="index.html">Back</a>
`,
  } },

  "PHP: login with sessions": { files: {
    "index.php": `<?php
session_start();                             // before any output

$users = ["admin" => password_hash("admin123", PASSWORD_DEFAULT), "asha" => password_hash("secret", PASSWORD_DEFAULT)];
$error = "";

if ($_SERVER["REQUEST_METHOD"] === "POST") {
    $user = strtolower(trim($_POST["user"] ?? ""));
    if (isset($users[$user]) && password_verify($_POST["pass"] ?? "", $users[$user])) {
        session_regenerate_id(true);
        $_SESSION["user"] = $user;
        header("Location: home.php");        // go there
        exit;
    }
    $error = "Wrong name or password.";
}
?>
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Login</title></head>
<body>
  <h1>Login</h1>
  <p style="color:crimson"><?= $error ?></p>
  <form method="post">
    <p>Name: <input name="user" value="admin"></p>
    <p>Password: <input name="pass" type="password"> (admin123)</p>
    <button>Log in</button>
  </form>
</body>
</html>
`,
    "home.php": `<?php
session_start();
if (!isset($_SESSION["user"])) {             // not logged in: back to the login page
    header("Location: index.php");
    exit;
}
$_SESSION["visits"] = ($_SESSION["visits"] ?? 0) + 1;
?>
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Home</title></head>
<body>
  <h1>Welcome, <?= htmlspecialchars($_SESSION["user"]) ?>!</h1>
  <p>You have seen this page <?= $_SESSION["visits"] ?> time(s) since you logged in.</p>
  <p><a href="home.php">Again</a> &middot; <a href="logout.php">Log out</a></p>
</body>
</html>
`,
    "logout.php": `<?php
session_start();
session_destroy();
header("Location: index.php");
`,
  } },

  "PHP: cookies, files and a visitor counter": { files: {
    "index.php": `<?php
// ---- a cookie stays in the browser of the visitor
if (isset($_POST["colour"])) {
    setcookie("colour", $_POST["colour"], time() + 86400 * 30);        // for 30 days
    $colour = $_POST["colour"];
} else {
    $colour = $_COOKIE["colour"] ?? "white";
}

// ---- a file stays on the server, for all visitors
$file = "counter.txt";
$count = file_exists($file) ? (int) file_get_contents($file) : 0;
file_put_contents($file, ++$count);
file_put_contents("visits.log", date("Y-m-d H:i:s") . "  visit $count\\n", FILE_APPEND);
?>
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Cookies and files</title></head>
<body style="background: <?= htmlspecialchars($colour) ?>">
  <h1>Visitor number <?= $count ?></h1>
  <form method="post">
    Background:
    <select name="colour">
      <?php foreach (["white", "lightyellow", "lightcyan", "mistyrose"] as $c): ?>
        <option <?= $c === $colour ? "selected" : "" ?>><?= $c ?></option>
      <?php endforeach ?>
    </select>
    <button>Remember it</button>
  </form>
  <h2>The last visits</h2>
  <pre><?= implode("", array_slice(file("visits.log"), -5)) ?></pre>
  <p>The panel <b>Files</b> shows counter.txt and visits.log.</p>
</body>
</html>
`,
  } },

  "PHP: file upload": { files: {
    "index.php": `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Upload</title></head>
<body>
  <h1>Upload a picture</h1>
  <!-- enctype is needed for files -->
  <form method="post" enctype="multipart/form-data">
    <input type="file" name="photo" accept="image/*">
    <button>Upload</button>
  </form>
  <?php
  if (isset($_FILES["photo"])) {
      $f = $_FILES["photo"];
      $type = strtolower(pathinfo($f["name"], PATHINFO_EXTENSION));
      if ($f["error"] !== UPLOAD_ERR_OK) {
          echo "<p>No file came (error {$f["error"]}).</p>";
      } elseif ($f["size"] > 2 * 1024 * 1024) {
          echo "<p>Too large: at most 2 MB.</p>";
      } elseif (!in_array($type, ["jpg", "jpeg", "png", "gif", "webp", "svg"])) {
          echo "<p>Only pictures, please.</p>";
      } else {
          $name = "photo_" . time() . "." . $type;             // a name of our own
          move_uploaded_file($f["tmp_name"], $name);
          echo "<p>" . htmlspecialchars($f["name"]) . ", " . round($f["size"] / 1024) . " KB, saved as $name</p>";
      }
  }
  foreach (glob("photo_*") as $p) echo "<img src='$p' width='200' alt=''> ";
  ?>
</body>
</html>
`,
  } },

  "PHP and MySQL: students (add, change, delete)": { files: {
    "index.php": `<?php include "db.php"; ?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"><title>Students</title>
  <style>body { font-family: sans-serif; } table { border-collapse: collapse; } td, th { border: 1px solid #aaa; padding: 6px 12px; }</style>
</head>
<body>
<?php
// ---- what the forms and links ask for
if (isset($_POST["save"])) {
    if ($_POST["id"] === "") {
        $stmt = mysqli_prepare($con, "INSERT INTO student (name, branch, cgpa) VALUES (?, ?, ?)");
        mysqli_stmt_bind_param($stmt, "ssd", $_POST["name"], $_POST["branch"], $_POST["cgpa"]);
    } else {
        $stmt = mysqli_prepare($con, "UPDATE student SET name = ?, branch = ?, cgpa = ? WHERE id = ?");
        mysqli_stmt_bind_param($stmt, "ssdi", $_POST["name"], $_POST["branch"], $_POST["cgpa"], $_POST["id"]);
    }
    mysqli_stmt_execute($stmt);
}
if (isset($_GET["delete"])) {
    mysqli_query($con, "DELETE FROM student WHERE id = " . (int) $_GET["delete"]);
    echo "<p>" . mysqli_affected_rows($con) . " student deleted.</p>";
}

$edit = ["id" => "", "name" => "", "branch" => "", "cgpa" => ""];
if (isset($_GET["edit"])) {
    $edit = mysqli_fetch_assoc(mysqli_query($con, "SELECT * FROM student WHERE id = " . (int) $_GET["edit"]));
}
?>
<h1>Students</h1>
<table>
  <tr><th>Id</th><th>Name</th><th>Branch</th><th>CGPA</th><th></th></tr>
  <?php
  $result = mysqli_query($con, "SELECT * FROM student ORDER BY name");
  while ($row = mysqli_fetch_assoc($result)) {
      echo "<tr><td>{$row['id']}</td><td>" . htmlspecialchars($row["name"]) . "</td><td>" . htmlspecialchars($row["branch"]) . "</td><td>{$row['cgpa']}</td>";
      echo "<td><a href='?edit={$row['id']}'>Change</a> <a href='?delete={$row['id']}'>Delete</a></td></tr>";
  }
  ?>
</table>
<p><?= mysqli_num_rows($result) ?> students</p>

<h2><?= $edit["id"] === "" ? "New student" : "Change student " . $edit["id"] ?></h2>
<form method="post" action="index.php">
  <input type="hidden" name="id" value="<?= $edit["id"] ?>">
  Name: <input name="name" required value="<?= htmlspecialchars($edit["name"]) ?>">
  Branch: <input name="branch" size="5" value="<?= htmlspecialchars($edit["branch"]) ?>">
  CGPA: <input name="cgpa" size="4" value="<?= $edit["cgpa"] ?>">
  <button name="save">Save</button>
</form>
</body>
</html>
`,
    "db.php": `<?php
// Connects to MySQL, and makes the table at the first visit. The Database panel shows it.
$con = mysqli_connect("localhost", "root", "", "college");
if (!$con) {
    die("Connection failed: " . mysqli_connect_error());
}

mysqli_query($con, "CREATE TABLE IF NOT EXISTS student (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(50) NOT NULL,
    branch VARCHAR(10),
    cgpa DECIMAL(4,2)
) ENGINE=InnoDB");

$n = mysqli_fetch_row(mysqli_query($con, "SELECT COUNT(*) FROM student"))[0];
if ($n == 0) {
    mysqli_query($con, "INSERT INTO student (name, branch, cgpa) VALUES ('Asha', 'CSE', 8.4), ('Rahul', 'ECE', 7.15), ('Meena', 'CSE', 9)");
}
`,
  } },

  "PHP and MySQL: PDO, prepared statements": { files: {
    "index.php": `<?php
try {
    $db = new PDO("mysql:host=localhost;dbname=shop;charset=utf8mb4", "root", "");
    $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);

    $db->exec("CREATE TABLE IF NOT EXISTS product (
        id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(40) UNIQUE, price DECIMAL(8,2), added DATETIME DEFAULT CURRENT_TIMESTAMP)");
    $db->exec("INSERT IGNORE INTO product (name, price) VALUES ('Pen', 10), ('Notebook', 45.5), ('Bag', 650), ('Bottle', 199), ('Lamp', 420)");

    // a transaction: both changes, or none
    if (isset($_POST["swap"])) {
        $db->beginTransaction();
        $db->exec("UPDATE product SET price = price + 5 WHERE name = 'Pen'");
        $db->exec("UPDATE product SET price = price - 5 WHERE name = 'Bag'");
        $db->commit();
    }

    // :max and :name are filled in by the database: no SQL injection
    $max = $_GET["max"] ?? 500;
    $name = $_GET["name"] ?? "";
    $stmt = $db->prepare("SELECT name, price, DATE_FORMAT(added, '%d %b %Y') AS day FROM product WHERE price <= :max AND name LIKE :name ORDER BY price");
    $stmt->execute([":max" => $max, ":name" => "%$name%"]);
    $rows = $stmt->fetchAll();
} catch (PDOException $e) {
    die("Database error: " . $e->getMessage());
}
?>
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Shop</title></head>
<body>
  <h1>Products</h1>
  <form>
    Name: <input name="name" value="<?= htmlspecialchars($name) ?>">
    at most <input name="max" size="6" value="<?= htmlspecialchars($max) ?>"> rupees
    <button>Search</button>
  </form>
  <ul>
    <?php foreach ($rows as $r): ?>
      <li><?= $r["name"] ?>: <?= $r["price"] ?> (since <?= $r["day"] ?>)</li>
    <?php endforeach ?>
  </ul>
  <p><?= count($rows) ?> found.
     Average price of all: <?= round($db->query("SELECT AVG(price) FROM product")->fetchColumn(), 2) ?></p>
  <form method="post"><button name="swap">Pen 5 rupees up, bag 5 down</button></form>
</body>
</html>
`,
  } },

  "PHP and MySQL: live search with AJAX": { files: {
    "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Live search</title>
  <style>body { font-family: sans-serif; max-width: 420px; margin: 30px auto; } input { width: 100%; padding: 8px; } li { padding: 4px 0; } b { background: gold; }</style>
</head>
<body>
  <h1>Find a city</h1>
  <input id="q" placeholder="Type a letter, such as g">
  <ul id="list"></ul>
  <script>
    const q = document.getElementById("q"), list = document.getElementById("list");
    q.addEventListener("input", async () => {
      const answer = await fetch("search.php?q=" + encodeURIComponent(q.value));
      const cities = await answer.json();
      list.innerHTML = "";
      for (const c of cities) {
        const li = document.createElement("li");
        li.textContent = c.name + ", " + c.state;
        list.append(li);
      }
      if (!cities.length && q.value) list.innerHTML = "<li>No city found</li>";
    });
  </script>
</body>
</html>
`,
    "search.php": `<?php
header("Content-Type: application/json");
$db = new mysqli("localhost", "root", "", "india");
$db->query("CREATE TABLE IF NOT EXISTS city (name VARCHAR(40) PRIMARY KEY, state VARCHAR(40))");
$db->query("INSERT IGNORE INTO city VALUES ('Guwahati','Assam'), ('Jorhat','Assam'), ('Dibrugarh','Assam'), ('Silchar','Assam'), ('Shillong','Meghalaya'),
  ('Agartala','Tripura'), ('Imphal','Manipur'), ('Kolkata','West Bengal'), ('Gangtok','Sikkim'), ('Delhi','Delhi'), ('Mumbai','Maharashtra'), ('Goa','Goa')");

$q = trim($_GET["q"] ?? "");
if ($q === "") { echo "[]"; exit; }

$stmt = $db->prepare("SELECT name, state FROM city WHERE name LIKE CONCAT(?, '%') ORDER BY name LIMIT 5");
$stmt->bind_param("s", $q);
$stmt->execute();
echo json_encode($stmt->get_result()->fetch_all(MYSQLI_ASSOC));
`,
  } },
};
