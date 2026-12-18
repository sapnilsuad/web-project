import assert from "node:assert/strict";
import test from "node:test";
import {
  canUserReviewTask,
  getBoardColumns,
  getTaskTargetColumnId,
  getTasksForBoardColumn,
  isTaskOverdue
} from "./taskHelpers.js";

const orgData = {
  organization: { _id: 1, creator: 1 },
  positions: [
    { _id: 1, name: "President", parent: null, isAdmin: true, memberIds: [{ _id: 1, fullName: "Aisha" }] },
    { _id: 2, name: "GS", parent: 1, isAdmin: false, memberIds: [{ _id: 2, fullName: "Adil" }, { _id: 3, fullName: "Rafi" }] },
    { _id: 3, name: "Member", parent: 2, isAdmin: false, memberIds: [{ _id: 4, fullName: "Sami" }] }
  ],
  departments: [
    { _id: 10, name: "Programming", headPosition: 2, members: [{ _id: 2, fullName: "Adil" }, { _id: 4, fullName: "Sami" }] }
  ]
};

test("routes multi-member position and department tasks to a single shared column (no duplicates)", () => {
  const admin = { id: 1, position: { _id: 1, isAdmin: true } };
  const cols = getBoardColumns(orgData, admin);
  const tasks = [
    { _id: 100, status: "Pending", assigneeType: "department", assigneeDepartment: { _id: 10, name: "Programming" } },
    { _id: 101, status: "Pending", assigneeType: "position", assigneePosition: { _id: 2, name: "GS" } },
    { _id: 102, status: "Pending", assigneeType: "member", assigneeMember: { _id: 4, fullName: "Sami" }, assigneePosition: { _id: 3, name: "Member" } }
  ];

  for (const task of tasks) {
    const matched = cols.filter(([colId]) => getTasksForBoardColumn([task], colId, orgData).length > 0);
    assert.equal(matched.length, 1, `Expected task ${task._id} in 1 column, found ${matched.length}`);
  }
  assert.equal(getTaskTargetColumnId(tasks[0], orgData), "department:10");
  assert.equal(getTaskTargetColumnId(tasks[1], orgData), "position:2");
  assert.equal(getTaskTargetColumnId(tasks[2], orgData), "member:4");
});

test("moves completed task to superior column when Submitted for Review and grants review permission", () => {
  const submittedTask = {
    _id: 200,
    status: "Submitted for Review",
    assigneeType: "member",
    assigneeMember: { _id: 4, fullName: "Sami" },
    assigneePosition: { _id: 3, name: "Member" },
    submittedTo: { _id: 2, fullName: "Adil" },
    submittedToPosition: { _id: 2, name: "GS" }
  };

  assert.equal(getTaskTargetColumnId(submittedTask, orgData), "member:2");
  assert.equal(canUserReviewTask(submittedTask, { id: 2, position: { _id: 2 } }, orgData.positions), true);
  assert.equal(canUserReviewTask(submittedTask, { id: 4, position: { _id: 3 } }, orgData.positions), false);
});

test("isTaskOverdue flags past-due active tasks but not completed or future tasks", () => {
  const past = new Date(Date.now() - 86400000).toISOString();
  const future = new Date(Date.now() + 86400000).toISOString();
  assert.equal(isTaskOverdue({ status: "Pending", deadline: past }), true);
  assert.equal(isTaskOverdue({ status: "Completed", deadline: past }), false);
  assert.equal(isTaskOverdue({ status: "In Progress", deadline: future }), false);
});
