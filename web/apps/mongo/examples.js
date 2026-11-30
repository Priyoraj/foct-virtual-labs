/* FoCT Virtual Labs - MongoDB Lab: example scripts (Samples & examples menu), a classic script.
   During an exam the lab server sends this file empty (server/exam_mode.py, EXAMPLE_STUBS).
   needs: the sample database an example loads first. */
self.FOCT_MONGO_EXAMPLES = [
  {
    title: "CRUD basics: insert, find, update, delete", needs: null, code: `// CRUD basics. Ctrl+Enter runs everything; select some lines to run only those.
use labdemo
db.friends.drop()

// Create
db.friends.insertOne({ name: "Asha", age: 21, city: "Guwahati", hobbies: ["music", "chess"] })
db.friends.insertMany([
{ name: "Bikash", age: 23, city: "Jorhat", hobbies: ["football"] },
{ name: "Chitra", age: 20, city: "Guwahati", hobbies: ["painting", "music"] },
{ name: "Dhruv", age: 22, city: "Tezpur" }
])

// Read
db.friends.find()
db.friends.find({ city: "Guwahati" }, { _id: 0, name: 1, age: 1 })
db.friends.findOne({ age: { $gt: 21 } })
db.friends.countDocuments()

// Update
db.friends.updateOne({ name: "Dhruv" }, { $set: { hobbies: ["cricket"] } })
db.friends.updateMany({}, { $inc: { age: 1 } })
db.friends.find({}, { _id: 0, name: 1, age: 1 }).sort({ age: -1 })

// Delete
db.friends.deleteOne({ name: "Bikash" })
db.friends.countDocuments()
`,
  },
  {
    title: "Query operators", needs: "college", code: `// Query operators on the college sample database
use college

// comparison: $gt $gte $lt $lte $ne $in $nin
db.students.find({ cgpa: { $gte: 8.5 } }, { _id: 0, name: 1, cgpa: 1 })
db.students.find({ dept: { $in: ["ECE", "ME"] } }, { _id: 0, name: 1, dept: 1 })

// logical: $and (implicit) $or $not $nor
db.students.find({ dept: "CSE", hostel: true }, { _id: 0, name: 1 })
db.students.find({ $or: [{ year: 4 }, { cgpa: { $lt: 7 } }] }, { _id: 0, name: 1, year: 1, cgpa: 1 })

// embedded documents: dot notation
db.students.find({ "address.city": "Jorhat" }, { _id: 0, name: 1, address: 1 })
db.students.find({ "marks.dbms": { $gt: 85 } }, { _id: 0, name: 1, "marks.dbms": 1 })

// arrays: a value, $all, $size
db.students.find({ skills: "Java" }, { _id: 0, name: 1, skills: 1 })
db.students.find({ skills: { $all: ["C", "Python"] } }, { _id: 0, name: 1 })
db.students.find({ skills: { $size: 4 } }, { _id: 0, name: 1, skills: 1 })

// regular expressions and missing fields
db.students.find({ name: /^R/ }, { _id: 0, name: 1 })
db.students.countDocuments({ phone: { $exists: false } })

// sort, skip, limit: the top three by CGPA
db.students.find({}, { _id: 0, name: 1, cgpa: 1 }).sort({ cgpa: -1 }).limit(3)
`,
  },
  {
    title: "Update operators and upsert", needs: "college", code: `// Update operators
use college

db.students.updateOne({ rollno: 2101 }, { $set: { "address.pin": 781026 }, $push: { skills: "MongoDB" } })
db.students.findOne({ rollno: 2101 }, { _id: 0, name: 1, skills: 1, address: 1 })

db.students.updateMany({ dept: "ME" }, { $set: { lab: "Workshop" } })
db.students.updateOne({ rollno: 2102 }, { $addToSet: { skills: "C" } })     // C is already there: not added again
db.students.updateOne({ rollno: 2102 }, { $pull: { skills: "Java" } })
db.students.updateOne({ rollno: 2103 }, { $unset: { phone: "" } })
db.students.updateOne({ rollno: 2104 }, { $rename: { hostel: "inHostel" } })
db.students.updateOne({ rollno: 2105 }, { $inc: { year: -1 }, $currentDate: { updatedAt: true } })

// the positional operator $ changes the array element that matched
db.students.updateOne({ rollno: 2101, skills: "C" }, { $set: { "skills.$": "C17" } })

// upsert: update if found, otherwise insert
db.students.updateOne({ rollno: 2199 }, { $set: { name: "New Student", dept: "CSE", year: 1 } }, { upsert: true })
db.students.replaceOne({ rollno: 2199 }, { rollno: 2199, name: "Replaced Student", dept: "ECE", year: 1 })

db.students.find({ rollno: { $in: [2101, 2102, 2103, 2104, 2199] } }, { _id: 0, marks: 0, joined: 0, email: 0 })
`,
  },
  {
    title: "Indexes and explain()", needs: "college", code: `// Indexes: compare a collection scan with an index scan
use college
db.students.dropIndexes()        // start again without extra indexes
db.students.getIndexes()

// No index on rollno yet: MongoDB examines every document (COLLSCAN)
db.students.find({ rollno: 2105 }).explain("executionStats")

db.students.createIndex({ rollno: 1 }, { unique: true })

// Now it looks up one index key (IXSCAN) and examines one document
db.students.find({ rollno: 2105 }).explain("executionStats")

// A unique index rejects duplicates
db.students.insertOne({ rollno: 2105, name: "Duplicate Roll Number" })

// A compound index serves queries on dept (and dept + cgpa)
db.students.createIndex({ dept: 1, cgpa: -1 })
db.students.find({ dept: "CSE", cgpa: { $gt: 8 } }).explain().queryPlanner.winningPlan
db.students.getIndexes()
db.students.dropIndex("dept_1_cgpa_-1")
`,
  },
  {
    title: "Aggregation: group and summarise", needs: "college", code: `// The aggregation pipeline
use college

// students and average CGPA in each department
db.students.aggregate([
{ $group: { _id: "$dept", students: { $sum: 1 }, avgCgpa: { $avg: "$cgpa" } } },
{ $sort: { avgCgpa: -1 } }
])

// the topper of each department
db.students.aggregate([
{ $sort: { cgpa: -1 } },
{ $group: { _id: "$dept", topper: { $first: "$name" }, cgpa: { $first: "$cgpa" } } },
{ $sort: { _id: 1 } }
])

// total marks with $project, then filter and sort
db.students.aggregate([
{ $project: { _id: 0, name: 1, total: { $add: ["$marks.dbms", "$marks.os", "$marks.cn"] } } },
{ $match: { total: { $gte: 230 } } },
{ $sort: { total: -1 } }
])

// how many students know each skill: $unwind makes one document per array element
db.students.aggregate([
{ $unwind: "$skills" },
{ $group: { _id: "$skills", count: { $sum: 1 } } },
{ $sort: { count: -1, _id: 1 } }
])

// CGPA bands with $bucket
db.students.aggregate([
{ $bucket: { groupBy: "$cgpa", boundaries: [0, 7, 8, 9, 10], default: "other",
             output: { count: { $sum: 1 }, names: { $push: "$name" } } } }
])
`,
  },
  {
    title: "Joins with $lookup and $unwind", needs: "shop", code: `// Joining collections in the online shop
use shop

// each order with its customer's name
db.orders.aggregate([
{ $lookup: { from: "customers", localField: "customer_id", foreignField: "_id", as: "customer" } },
{ $unwind: "$customer" },
{ $project: { _id: 0, order_date: 1, status: 1, total: 1, customer: "$customer.name" } },
{ $limit: 5 }
])

// revenue per category: one document per order line, joined with products
db.orders.aggregate([
{ $match: { status: { $ne: "cancelled" } } },
{ $unwind: "$items" },
{ $lookup: { from: "products", localField: "items.product_id", foreignField: "_id", as: "product" } },
{ $unwind: "$product" },
{ $group: { _id: "$product.category",
            revenue: { $sum: { $multiply: ["$items.qty", "$items.price"] } },
            units: { $sum: "$items.qty" } } },
{ $sort: { revenue: -1 } }
])

// customers who have never ordered
db.customers.aggregate([
{ $lookup: { from: "orders", localField: "_id", foreignField: "customer_id", as: "orders" } },
{ $match: { orders: { $size: 0 } } },
{ $project: { _id: 0, name: 1, city: 1 } }
])

// sales per month
db.orders.aggregate([
{ $match: { status: { $ne: "cancelled" } } },
{ $group: { _id: { $dateToString: { format: "%Y-%m", date: "$order_date" } }, orders: { $sum: 1 }, sales: { $sum: "$total" } } },
{ $sort: { _id: 1 } }
])
`,
  },
  {
    title: "Map-Reduce", needs: "shop", code: `// Total amount spent by each customer, the classic map-reduce way
use shop

var mapFn = function () { emit(this.customer_id, this.total); };
var reduceFn = function (key, values) { return Array.sum(values); };

db.orders.mapReduce(mapFn, reduceFn, { query: { status: "delivered" }, out: "customer_totals" })
db.customer_totals.find().sort({ value: -1 })

// orders per payment method, results returned inline
db.orders.mapReduce(
function () { emit(this.payment, 1); },
function (key, values) { return Array.sum(values); },
{ out: { inline: 1 } }
)

// the same total with the aggregation pipeline (the recommended way today)
db.orders.aggregate([
{ $match: { status: "delivered" } },
{ $group: { _id: "$customer_id", value: { $sum: "$total" } } },
{ $sort: { value: -1 } }
])
`,
  },
  {
    title: "Text search", needs: "library", code: `// Full-text search needs a text index
use library
db.books.createIndex({ title: "text", summary: "text" })

db.books.find({ $text: { $search: "database" } }, { _id: 0, title: 1 })

// several words match any of them; -word excludes; sort by relevance
db.books.find(
{ $text: { $search: "python data -web" } },
{ _id: 0, title: 1, score: { $meta: "textScore" } }
).sort({ score: { $meta: "textScore" } })

// an exact phrase
db.books.find({ $text: { $search: "\\"operating system\\"" } }, { _id: 0, title: 1 })

// regex search without an index
db.books.find({ title: { $regex: "comp", $options: "i" } }, { _id: 0, title: 1, year: 1 })
`,
  },
  {
    title: "Schema validation", needs: null, code: `// A collection that only accepts valid documents
use labdemo
db.employees.drop()

db.createCollection("employees", {
validator: {
  $jsonSchema: {
    bsonType: "object",
    required: ["name", "email", "salary"],
    properties: {
      name: { bsonType: "string", description: "must be a string" },
      email: { bsonType: "string", pattern: "^.+@.+$" },
      salary: { bsonType: "number", minimum: 10000 },
      dept: { enum: ["CSE", "ECE", "ME", "CE"] }
    }
  }
}
})

db.employees.insertOne({ name: "Mridul", email: "mridul@example.com", salary: 45000, dept: "CSE" })
db.employees.insertOne({ name: "Tina", email: "tina-at-example", salary: 5000 })       // rejected
db.employees.insertOne({ name: "Barun", email: "barun@example.com", salary: 30000, dept: "IT" })  // rejected
db.employees.find()
`,
  },
  {
    title: "Cursors and JavaScript", needs: null, code: `// The shell is JavaScript: loops, functions and cursors
use labdemo
db.numbers.drop()

for (let i = 1; i <= 50; i++) {
db.numbers.insertOne({ n: i, square: i * i, even: i % 2 === 0 })
}
db.numbers.countDocuments({ even: true })

db.numbers.find({ n: { $lte: 5 } }).forEach(doc => print(doc.n, "squared is", doc.square))

const cur = db.numbers.find({ square: { $gt: 2000 } }).sort({ n: 1 })
while (cur.hasNext()) {
printjson(cur.next())
}

// find() shows 20 documents at a time: then run  it  to see the next 20
db.numbers.find({}, { _id: 0, n: 1, square: 1 })
`,
  },
];
