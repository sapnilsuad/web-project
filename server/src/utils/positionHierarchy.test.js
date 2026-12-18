import assert from "node:assert/strict";
import test from "node:test";
import {
  isPositionAncestor,
  isTaskAssignedToSuperior,
  isTaskAssignee,
  isTaskSupervisor
} from "./positionHierarchy.js";

const positions = [
  { id: 1, parent_id: null },
  { id: 2, parent_id: 1 },
  { id: 3, parent_id: 2 },
  { id: 4, parent_id: 1 },
];

test("recognizes superior positions but not the same or a peer position", () => {
  assert.equal(isPositionAncestor(1, 3, positions), true);
  assert.equal(isPositionAncestor(2, 3, positions), true);
  assert.equal(isPositionAncestor(3, 3, positions), false);
  assert.equal(isPositionAncestor(4, 3, positions), false);
});

test("stops safely when the stored hierarchy contains a cycle", () => {
  const cyclicPositions = [
    { id: 1, parent_id: 2 },
    { id: 2, parent_id: 1 },
  ];

  assert.equal(isPositionAncestor(3, 1, cyclicPositions), false);
});

test("identifies tasks assigned to an ancestor position", () => {
  assert.equal(isTaskAssignedToSuperior(3, { assigneePosition: { id: 1 } }, positions), true);
  assert.equal(isTaskAssignedToSuperior(3, { assigneePosition: { id: 3 } }, positions), false);
  assert.equal(isTaskAssignedToSuperior(3, { assigneePosition: null }, positions), false);
  assert.equal(isTaskAssignedToSuperior(3, {
    assigneeType: "member",
    assigneePosition: { id: 1 },
  }, positions), true);
  assert.equal(isTaskAssignedToSuperior(3, {
    assigneeType: "department",
    assigneeDepartment: { headPositionId: 1 },
  }, positions), true);
});

test("allows a superior to act on a descendant position's task, but not the reverse", () => {
  const task = { assigneeType: "position", assigneePosition: { id: 3 } };

  assert.equal(isTaskSupervisor(1, task, positions), true);
  assert.equal(isTaskSupervisor(2, task, positions), true);
  assert.equal(isTaskSupervisor(3, task, positions), false);
  assert.equal(isTaskSupervisor(4, task, positions), false);
});

test("matches the exact responsible member, position, or department", () => {
  assert.equal(isTaskAssignee({ id: 8 }, { assigneeType: "member", assigneeMember: { id: 8 } }), true);
  assert.equal(isTaskAssignee({ id: 9 }, { assigneeType: "member", assigneeMember: { id: 8 } }), false);
  assert.equal(isTaskAssignee({ id: 8, position: { id: 3 } }, { assigneeType: "position", assigneePosition: { id: 3 } }), true);
  assert.equal(isTaskAssignee({ id: 8, department: { id: 4 } }, { assigneeType: "department", assigneeDepartment: { id: 4 } }), true);
});
