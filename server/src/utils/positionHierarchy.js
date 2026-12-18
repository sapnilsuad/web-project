export function isPositionAncestor(ancestorId, positionId, positions) {
  if (ancestorId == null || positionId == null) return false;

  const ancestor = String(ancestorId);
  const visited = new Set([String(positionId)]);
  let current = positions.find(position => String(position.id ?? position._id) === String(positionId));

  while (current) {
    const parentId = current.parent_id ?? current.parent;
    if (parentId == null) return false;

    const parentKey = String(parentId);
    if (parentKey === ancestor) return true;
    if (visited.has(parentKey)) return false;

    visited.add(parentKey);
    current = positions.find(position => String(position.id ?? position._id) === parentKey);
  }

  return false;
}

export function isTaskAssignedToSuperior(positionId, task, positions) {
  return isPositionAncestor(getTaskAssigneePositionId(task), positionId, positions);
}

export function getTaskAssigneePositionId(task) {
  if (task.assigneeType === "department") return task.assigneeDepartment?.headPositionId ?? null;
  return task.assigneePosition?.id ?? task.assigneePosition?._id ?? null;
}

export function isTaskSupervisor(positionId, task, positions) {
  return isPositionAncestor(positionId, getTaskAssigneePositionId(task), positions);
}

export function isTaskAssignee(user, task) {
  if (task.assigneeType === "member") {
    const assigneeId = task.assigneeMember?.id ?? task.assigneeMember?._id;
    return assigneeId != null && user.id != null && String(assigneeId) === String(user.id);
  }
  if (task.assigneeType === "position") {
    const assigneeId = task.assigneePosition?.id ?? task.assigneePosition?._id;
    const positionId = user.position?.id ?? user.position?._id;
    return assigneeId != null && positionId != null && String(assigneeId) === String(positionId);
  }
  if (task.assigneeType === "department") {
    const assigneeId = task.assigneeDepartment?.id ?? task.assigneeDepartment?._id;
    const departmentId = user.department?.id ?? user.department?._id;
    return assigneeId != null && departmentId != null && String(assigneeId) === String(departmentId);
  }
  return false;
}
