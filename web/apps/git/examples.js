// Guides of the Git lab. "@ folder", "! command" prepares, "$ command" is a step, "? text :: command" a check, "# " a heading.
export const EXAMPLES = [
  {
    title: "First commits",
    guide: `@ diary
A **repository** is a folder whose versions Git keeps. First tell Git who you are; the name goes into every commit (put in your own):
$ git config --global user.name "Asha Das"
$ git config --global user.email asha@example.com
Make the folder a repository. Git puts everything it knows into a hidden folder, \`.git\`:
$ git init
Write a file. You can also use \`nano diary.txt\`, which opens it in the editor:
$ echo "Monday: installed Git" > diary.txt
$ git status
Git sees the file but does not keep it yet: it is **untracked**. \`git add\` puts it into the **staging area**, the list of what goes into the next commit:
$ git add diary.txt
$ git status
$ git commit -m "Start the diary"
The first commit appears in the history. Now change the file and commit again. \`-a\` adds all files that Git knows already:
$ echo "Tuesday: first commits" >> diary.txt
$ git diff
$ git commit -am "Add Tuesday"
$ git log
$ git log --oneline
Every commit has a **hash**, a number made from its content, and knows its parent: the line in the picture.
`,
  },
  {
    title: "The staging area: what goes into the next commit",
    guide: `@ shop
! git init -q
! printf 'rice 60\\nsugar 45\\n' > prices.txt
! echo "Prices in rupees" > readme.txt
! git add . && git commit -q -m "First prices"
Two files, one commit. Now change both, for two different reasons:
$ echo "tea 120" >> prices.txt
$ echo "Ask Ravi for changes" >> readme.txt
$ git status
Look into **Files** on the right: both are changed in the working folder, but the staging area is still the same as the last commit. \`git diff\` shows the difference line by line:
$ git diff
The two changes should become two commits. Stage only one file:
$ git add prices.txt
$ git status
\`git diff\` now shows only what is not staged; \`git diff --staged\` shows what the next commit takes:
$ git diff
$ git diff --staged
$ git commit -m "Add the price of tea"
$ git add readme.txt
$ git commit -m "Say whom to ask"
$ git log --oneline --stat
Something staged by mistake? Take it out again; the file itself stays as it is:
$ echo "test" > rubbish.txt
$ git add rubbish.txt
$ git restore --staged rubbish.txt
$ git status
`,
  },
  {
    title: "Files to ignore, rename and delete",
    guide: `@ project
! git init -q
! mkdir src && echo 'int main() { return 0; }' > src/main.c && echo "My project" > readme.txt
! git add . && git commit -q -m "Program and readme"
Programs make files that nobody wants in the history: results, logs, secrets.
$ mkdir build
$ echo "binary" > build/main.exe
$ echo "password=123" > secret.cfg
$ git status
A file named \`.gitignore\` lists what Git shall not see:
$ printf 'build/\\n*.cfg\\n' > .gitignore
$ git status
$ git add .gitignore
$ git commit -m "Ignore results and settings"
Rename with \`git mv\`, delete with \`git rm\`: both change the working folder and the staging area together.
$ git mv readme.txt README.md
$ git status
$ git commit -m "Rename the readme"
$ git rm src/main.c
$ git commit -m "Remove the old program"
$ git log --oneline --name-status
Nothing is lost: the deleted file is still in the older commits.
$ git show HEAD~1:src/main.c
$ git restore --source HEAD~1 src/main.c
$ git status
`,
  },
  {
    title: "Undoing: restore, amend, revert, reset",
    guide: `@ essay
! git init -q
! echo "Introduction" > essay.txt && git add . && git commit -q -m "Introduction"
! echo "Main part" >> essay.txt && git commit -q -am "Main part"
! echo "The end" >> essay.txt && git commit -q -am "The end"
# A change that is not committed
You wrote nonsense and want the file back as it was in the last commit:
$ echo "blah blah" >> essay.txt
$ git diff
$ git restore essay.txt
$ cat essay.txt
# The last commit was not right
Something was forgotten, or the message is wrong. \`--amend\` makes the last commit anew:
$ echo "Literature: two books" >> essay.txt
$ git commit -a --amend -m "The end, with literature"
Look at the history: the old commit is still there (pale), but no branch leads to it.
# A commit that others already have
\`git revert\` makes a **new** commit that takes back an old one. Nothing disappears, so it is safe after \`git push\`:
$ git revert HEAD
$ git log --oneline
$ cat essay.txt
# Back to an earlier commit
\`git reset\` moves the branch. With \`--hard\` the files change too, and commits after that point are left behind:
$ git reset --hard HEAD~2
$ git log --oneline
A mistake? The **reflog** remembers where you were; go back:
$ git reflog
$ git reset --hard HEAD@{1}
$ git log --oneline
`,
  },
  {
    title: "Branches and merging",
    guide: `@ website
! git init -q
! echo "<h1>Our college</h1>" > index.html && git add . && git commit -q -m "Start page"
! echo "<p>Welcome</p>" >> index.html && git commit -q -am "Welcome text"
A **branch** is a second line of work. Make one and go to it:
$ git switch -c contact
$ echo "<p>Phone: 12345</p>" > contact.html
$ git add contact.html
$ git commit -m "Contact page"
$ git branch
The commit is on \`contact\` only. Back on \`main\` the file is gone, until it is merged:
$ git switch main
$ ls
$ git merge contact
That was a **fast-forward**: \`main\` had no new commits, so the name only moved. Now both lines go on:
$ git switch -c news
$ echo "<p>Exams in May</p>" > news.html
$ git add news.html
$ git commit -m "News page"
$ git switch main
$ echo "<p>Guwahati</p>" >> index.html
$ git commit -am "Add the town"
$ git merge news -m "Merge the news page"
This time Git made a **merge commit** with two parents: look at the picture.
$ git log --oneline --graph
Merged branches are not needed any more. Deleting one deletes only the name:
$ git branch -d contact
$ git branch -d news
`,
  },
  {
    title: "A merge conflict",
    guide: `@ menu
! git init -q
! printf 'Breakfast: puri\\nLunch: rice\\nDinner: roti\\n' > menu.txt && git add . && git commit -q -m "Menu of the canteen"
! git switch -q -c ravi && printf 'Breakfast: puri\\nLunch: biryani\\nDinner: roti\\n' > menu.txt && git commit -q -am "Biryani for lunch"
! git switch -q main && printf 'Breakfast: puri\\nLunch: fish curry\\nDinner: roti\\n' > menu.txt && git commit -q -am "Fish curry for lunch"
Two people changed **the same line** in two branches:
$ git log --oneline --graph --all
$ git diff main ravi
Git cannot know which one is right. Try to merge:
$ git merge ravi
$ git status
The file now has both versions, between marks:
$ cat menu.txt
Open the file (\`nano menu.txt\`), write the line as it shall be, for example \`Lunch: fish curry or biryani\`, and delete the three lines with \`<<<<<<<\`, \`=======\` and \`>>>>>>>\`. Or let this command do it:
$ printf 'Breakfast: puri\\nLunch: fish curry or biryani\\nDinner: roti\\n' > menu.txt
\`git add\` tells Git that the conflict is solved, \`git commit\` finishes the merge:
$ git add menu.txt
$ git commit -m "Merge Ravi's menu: both dishes"
$ git log --oneline --graph
If a merge gets out of hand: \`git merge --abort\` goes back to where you were before it.
`,
  },
  {
    title: "Rebase: a straight history",
    guide: `@ recipes
! git init -q
! echo "Tea: water, leaves, milk" > tea.txt && git add . && git commit -q -m "Recipe for tea"
! git switch -q -c coffee && echo "Coffee: water, powder" > coffee.txt && git add . && git commit -q -m "Recipe for coffee"
! echo "Add sugar" >> coffee.txt && git commit -q -am "Coffee with sugar"
! git switch -q main && echo "Lassi: curd, sugar" > lassi.txt && git add . && git commit -q -m "Recipe for lassi"
The branch \`coffee\` started before the recipe for lassi came to \`main\`. A merge would make a merge commit. **Rebase** instead moves your commits onto the newest commit:
$ git switch coffee
$ git log --oneline --graph --all
$ git rebase main
$ git log --oneline --graph --all
The commits have new hashes: they are **copies** with another parent. The old ones are left behind (pale in the picture). Now \`main\` can be moved forward without a merge commit:
$ git switch main
$ git merge coffee
$ git log --oneline --graph
**The rule:** rebase only commits that you have not pushed yet. Others who have the old ones would get both.
`,
  },
  {
    title: "Tidy up commits with rebase -i",
    guide: `@ report
! git init -q
! echo "Title" > report.txt && git add . && git commit -q -m "Start of the report"
! echo "Chapter 1" >> report.txt && git commit -q -am "Chapter 1"
! echo "Chapter 2" >> report.txt && git commit -q -am "wip"
! echo "Chapter 2, part b" >> report.txt && git commit -q -am "more"
! echo "Chapter 2, part c" >> report.txt && git commit -q -am "oops, forgot this"
Before others see your work, make good commits of it.
$ git log --oneline
The last three belong together. \`-i\` lets you say what happens to each commit:
$ git rebase -i HEAD~3
In the window, change \`pick\` before the second and the third commit to \`squash\` (or only \`s\`), then save. A second window asks for one message, such as \`Chapter 2\`.
$ git log --oneline
The same window can also reorder commits (move the lines), change a message (\`reword\`), stop at a commit (\`edit\`) or leave one out (\`drop\`).
$ git show --stat
`,
  },
  {
    title: "Stash and cherry-pick",
    guide: `@ game
! git init -q
! echo "score = 0" > game.py && git add . && git commit -q -m "The game"
! git switch -q -c levels && echo "level = 1" > level.py && git add . && git commit -q -m "Levels"
! echo "score = max(score, 0)" >> game.py && git commit -q -am "Fix: no negative score"
! echo "level = 2" >> level.py && git commit -q -am "Second level"
# Put work aside
You are in the middle of something:
$ echo "sound = True" >> game.py
$ git status
Now something urgent has to be done on \`main\`. **Stash** puts the change aside and cleans the folder:
$ git stash
$ git stash list
$ git switch main
$ cat game.py
# Take a single commit
\`main\` needs the fix of the score, but not the unfinished levels:
$ git log --oneline levels
$ git cherry-pick levels~1
$ cat game.py
Only this commit was copied. Back to the work that was put aside:
$ git switch levels
$ git stash pop
$ git status
`,
  },
  {
    title: "A server: push, clone and pull",
    guide: `@ team
! mkdir asha && cd asha && git init -q && git config user.name Asha && git config user.email asha@example.com
! printf 'Party\\n- tea\\n' > list.txt && git add . && git commit -q -m "Shopping list"
! cd ~/team && rm -rf /srv/git/party.git
Two people work together. Asha has a repository. She connects it with a **remote**, by custom named \`origin\`. (The lab has its own server that answers to such addresses.)
$ cd ~/team/asha
$ git remote add origin https://github.com/foct/party.git
$ git push -u origin main
Ravi gets a complete copy, with the whole history:
$ cd ~/team
$ git clone https://github.com/foct/party.git ravi
$ cd ravi
$ git config user.name Ravi
$ git log
Ravi adds something and pushes it:
$ echo "- samosas" >> list.txt
$ git commit -am "Samosas"
$ git push
Asha does not see it before she asks the server. \`fetch\` only looks, \`pull\` also merges:
$ cd ~/team/asha
$ cat list.txt
$ git fetch
$ git status
$ git pull
$ cat list.txt
\`origin/main\` (red in the picture) is where the branch was on the server when you last looked. Choose “party.git on the server” above the picture to see the server itself.
`,
  },
  {
    title: "The push is rejected",
    guide: `@ pair
! rm -rf /srv/git/notes.git && git init -q --bare /srv/git/notes.git
! git clone -q https://github.com/foct/notes.git asha && cd asha && git config user.name Asha && echo "Chapter 1: Asha" > one.txt && git add . && git commit -q -m "Chapter 1" && git push -q -u origin main
! cd ~/pair && git clone -q https://github.com/foct/notes.git ravi && cd ravi && git config user.name Ravi && echo "Chapter 2: Ravi" > two.txt && git add . && git commit -q -m "Chapter 2" && git push -q
! cd ~/pair/asha
You are Asha. While you were writing, Ravi was faster and pushed his chapter.
$ echo "Chapter 3: Asha" > three.txt
$ git add three.txt
$ git commit -m "Chapter 3"
$ git push
**Rejected:** the server has a commit that you do not have. First get it. \`git pull\` would make a merge commit; with \`--rebase\` your commit is put on top of Ravi's:
$ git fetch
$ git log --oneline --graph --all
$ git pull --rebase
$ git log --oneline --graph --all
$ git push
Never answer a rejected push with \`--force\` in a shared branch: it throws away what the others did.
`,
  },
  {
    title: "Versions: tags and going back in time",
    guide: `@ app
! git init -q
! echo "print('Hello')" > app.py && git add . && git commit -q -m "First version"
! echo "print('How are you?')" >> app.py && git commit -q -am "Ask how they are"
! echo "print('Bye')" >> app.py && git commit -q -am "Say goodbye"
A **tag** gives a commit a name that does not move, for example a version that was handed in:
$ git log --oneline
$ git tag v1.0 HEAD~2
$ git tag -a v1.1 -m "Version for the exam"
$ git tag
$ git show v1.1
Look at an old version. Git explains that you are not on a branch then (**detached HEAD**):
$ git checkout v1.0
$ cat app.py
$ git status
Something to repair in the old version? Make a branch from here:
$ git switch -c repair-1.0
$ echo "print('Hello, all')" > app.py
$ git commit -am "Greet everybody"
$ git switch main
$ git describe
$ git diff v1.0 v1.1
`,
  },
  {
    title: "Which commit broke it? bisect and blame",
    guide: `@ bug
! git init -q
! printf 'price = 100\\ntax = 18\\n' > shop.cfg && echo 'grep -q "tax = 18" shop.cfg' > test.sh && git add . && git commit -q -m "Prices and a test"
! for i in 1 2 3; do echo "item$i = $i" >> shop.cfg; git commit -q -am "Add item $i"; done
! sed -i 's/tax = 18/tax = 81/' shop.cfg && git commit -q -am "Clean up the file"
! for i in 4 5 6; do echo "item$i = $i" >> shop.cfg; git commit -q -am "Add item $i"; done
The test fails today, but it worked in the first commit:
$ sh test.sh && echo fine || echo broken
$ git log --oneline
**Bisect** halves the history until the guilty commit is found. Tell it a bad and a good commit:
$ git bisect start
$ git bisect bad
$ git bisect good HEAD~7
Git checked out a commit in the middle. Test it and say \`git bisect good\` or \`git bisect bad\`, again and again; or let a command decide each time:
$ git bisect run sh test.sh
There it is. Go back, and look at who changed the line:
$ git bisect reset
$ git blame shop.cfg
$ git log --oneline -n 1 -- test.sh
`,
  },
  {
    title: "Inside Git: blobs, trees and commits",
    guide: `@ inside
$ git init
$ ls -a .git
Open **Inside .git** on the right and follow along. Git stores three kinds of objects. The content of a file is a **blob**; its name is the SHA-1 hash of the content:
$ echo "Hello" > hello.txt
$ git hash-object hello.txt
$ git add hello.txt
$ git cat-file -t e965047
$ git cat-file -p e965047
The same content always has the same name, on every computer. A **tree** is a folder: names and the blobs behind them. A **commit** points to a tree and to its parent:
$ git commit -m "One file"
$ git cat-file -p HEAD
$ git cat-file -p HEAD^{tree}
A **branch** is nothing but a small file with the hash of a commit, and \`HEAD\` says on which branch you are:
$ cat .git/HEAD
$ cat .git/refs/heads/main
$ git rev-parse HEAD
A second file with the same content needs no new blob:
$ cp hello.txt copy.txt
$ git add copy.txt
$ git commit -m "A copy"
$ git ls-tree HEAD
$ git count-objects
`,
  },
  {
    title: "Exercise 1: three commits",
    exercise: true,
    guide: `@ poem
Make a repository in this folder, with a file \`poem.txt\` and **three commits**: each one adds a line to the poem. The messages shall say what was added.
? The folder is a repository :: git rev-parse --is-inside-work-tree
? \`poem.txt\` is in the last commit :: git show HEAD:poem.txt
? It has three lines or more :: test "$(git show HEAD:poem.txt | wc -l)" -ge 3
? There are three commits or more :: test "$(git rev-list --count HEAD)" -ge 3
? Nothing is left uncommitted :: test -d .git && test -z "$(git status --porcelain)"
Commands that you need: \`git init\`, \`git add\`, \`git commit\`.
`,
  },
  {
    title: "Exercise 2: two branches become one",
    exercise: true,
    guide: `@ garden
! git init -q
! echo "Garden" > plan.txt && git add . && git commit -q -m "Plan of the garden"
In this repository, make a branch \`flowers\` with a new file \`flowers.txt\` and a branch \`trees\` with a new file \`trees.txt\`, both starting at \`main\`. Merge both into \`main\`, then delete the two branches.
? \`flowers.txt\` is in main :: git show main:flowers.txt
? \`trees.txt\` is in main :: git show main:trees.txt
? There is a merge commit with two parents :: git log main --format=%p | grep -q ' '
? The branches are deleted :: test "$(git branch | wc -l)" -eq 1
? You are on main, and nothing is left uncommitted :: test "$(git branch --show-current)" = main && test -z "$(git status --porcelain)"
`,
  },
  {
    title: "Exercise 3: solve a conflict",
    exercise: true,
    guide: `@ trip
! git init -q
! printf 'Trip to Kaziranga\\nDate: 5 March\\nBus: 7 am\\n' > trip.txt && git add . && git commit -q -m "Plan of the trip"
! git switch -q -c later && sed -i 's/5 March/12 March/' trip.txt && git commit -q -am "One week later"
! git switch -q main && sed -i 's/5 March/6 March/; s/7 am/6 am/' trip.txt && git commit -q -am "One day later, earlier bus"
Merge the branch \`later\` into \`main\`. The date shall be **12 March**, the bus leaves at **6 am**.
? \`later\` is merged into main :: git merge-base --is-ancestor later main
? The date is 12 March :: git show main:trip.txt | grep -qx 'Date: 12 March'
? The bus leaves at 6 am :: git show main:trip.txt | grep -qx 'Bus: 6 am'
? The file has three lines, without marks :: test "$(git show main:trip.txt | wc -l)" -eq 3
? Nothing is left uncommitted :: test -z "$(git status --porcelain)"
`,
  },
  {
    title: "Exercise 4: bring back lost work",
    exercise: true,
    guide: `@ rescue
! git init -q
! echo "Thesis" > thesis.txt && git add . && git commit -q -m "Title"
! echo "Chapter 1" >> thesis.txt && git commit -q -am "Chapter 1"
! echo "Chapter 2, three weeks of work" >> thesis.txt && git commit -q -am "Chapter 2"
! git reset -q --hard HEAD~1
Somebody typed \`git reset --hard HEAD~1\`: chapter 2 is gone. Bring the commit back into \`main\`. (Git forgets nothing at once: which command shows where \`HEAD\` has been?)
? Chapter 2 is back in the file :: grep -q "Chapter 2" thesis.txt
? The commit “Chapter 2” is in main again :: git log main --format=%s | grep -qx "Chapter 2"
? main has three commits :: test "$(git rev-list --count main)" -eq 3
`,
  },
  {
    title: "Exercise 5: one good commit instead of four",
    exercise: true,
    guide: `@ polish
! git init -q
! echo "def add(a, b):" > calc.py && git add . && git commit -q -m "Start"
! echo "  retrun a + b" >> calc.py && git commit -q -am "add"
! sed -i 's/retrun/return/' calc.py && git commit -q -am "typo"
! echo "" >> calc.py && git commit -q -am "newline"
! echo "print(add(2, 3))" >> calc.py && git commit -q -am "try it"
The last four commits belong together. Make **one** commit of them, with the message \`Add a function for sums\`. The file must stay as it is.
? There are two commits on main :: test "$(git rev-list --count main)" -eq 2
? The message is right :: test "$(git log -1 --format=%s main)" = "Add a function for sums"
? The first commit is the same as before :: test "$(git log --format=%s main | tail -1)" = Start
? The program is unchanged :: git show main:calc.py | grep -q "return a + b" && git show main:calc.py | grep -q "print(add(2, 3))"
Two ways lead there: \`git rebase -i\`, or \`git reset --soft\` and a new commit.
`,
  },
  {
    title: "Exercise 6: a wrong commit is on the server",
    exercise: true,
    guide: `@ oops
! rm -rf /srv/git/site.git && git init -q && git remote add origin https://github.com/foct/site.git
! echo "Home" > home.txt && git add . && git commit -q -m "Home page"
! echo "Delete everything!" > danger.txt && git add . && git commit -q -m "Dangerous file"
! echo "About us" > about.txt && git add . && git commit -q -m "About page"
! git push -q -u origin main
The commit “Dangerous file” was pushed by mistake, and others have it already: the history must not be rewritten. Take back **only this commit** with a new one and push it.
? \`danger.txt\` is gone, \`about.txt\` is still there :: test ! -e danger.txt && test -e about.txt
? The old commits are all still there :: git log --format=%s | grep -qx "Dangerous file" && git log --format=%s | grep -qx "About page"
? There is a fourth commit :: test "$(git rev-list --count HEAD)" -eq 4
? The server has it too :: git fetch -q && test "$(git rev-parse main)" = "$(git rev-parse origin/main)"
`,
  },
];
