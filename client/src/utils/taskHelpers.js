export function errorMessage(error) {
  return error?.response?.data?.message || "Something went wrong";
}

export function getLocalDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isTaskOverdue(task) {
  if (!task?.deadline || task.status === "Completed") return false;
  return new Date(task.deadline).getTime() < Date.now();
}

export function getBoardMember(memberId, orgData) {
  for (const position of orgData?.positions || []) {
    const member = (position.memberIds || []).find(item => String(item._id || item.id) === String(memberId));
    if (member) {
      const department = (orgData?.departments || []).find(item =>
        (item.members || []).some(person => String(person._id || person.id) === String(memberId))
      );
      return { member, position, department };
    }
  }
  return null;
}

export function getTaskAssigneeLabel(task, orgData, columnId) {
  if (task.assigneeMember) {
    return `${task.assigneeMember.fullName} · ${task.assigneePosition?.name || "Member"}`;
  }
  if (task.assigneeType === "department" && task.assigneeDepartment) {
    const [columnType, memberId] = (columnId || "").split(":");
    if (columnType === "member") {
      const boardMember = getBoardMember(memberId, orgData);
      return `${boardMember?.member.fullName || "Member"} · ${task.assigneeDepartment.name}`;
    }
    const department = orgData?.departments?.find(item => String(item._id) === String(task.assigneeDepartment._id));
    const names = (department?.members || []).map(member => member.fullName).filter(Boolean);
    return `${names.length ? names.join(", ") : "No members assigned"} · ${task.assigneeDepartment.name}`;
  }
  if (task.assigneePosition) {
    const [columnType, memberId] = (columnId || "").split(":");
    if (columnType === "member") {
      const boardMember = getBoardMember(memberId, orgData);
      return `${boardMember?.member.fullName || "Member"} · ${task.assigneePosition.name}`;
    }
    const position = orgData?.positions?.find(item => String(item._id) === String(task.assigneePosition._id));
    const names = (position?.memberIds || []).map(member => member.fullName).filter(Boolean);
    return `${names.length ? names.join(", ") : "No member assigned"} · ${task.assigneePosition.name}`;
  }
  return "Unassigned";
}

export function isPositionAncestor(ancestorId, positionId, positions) {
  if (ancestorId == null || positionId == null) return false;
  const ancestor = String(ancestorId);
  const visited = new Set([String(positionId)]);
  let current = positions.find(position => String(position._id) === String(positionId));
  while (current?.parent != null) {
    const parentId = String(current.parent);
    if (parentId === ancestor) return true;
    if (visited.has(parentId)) return false;
    visited.add(parentId);
    current = positions.find(position => String(position._id) === parentId);
  }
  return false;
}

export function getDestinationPositionId(columnId, orgData) {
  const [type, id] = columnId.split(":");
  if (type === "position") return orgData?.positions?.find(position => String(position._id) === id)?._id;
  if (type === "member") return getBoardMember(id, orgData)?.position?._id;
  if (type === "department") return orgData?.departments?.find(department => String(department._id) === id)?.headPosition;
  return null;
}

export function getTaskAssigneePositionId(task) {
  if (task.assigneeType === "department") return task.assigneeDepartment?.headPositionId;
  return task.assigneePosition?._id || task.assigneePosition?.id;
}

export function isTaskAssigneeForUser(task, user) {
  if (task.assigneeType === "member") {
    const assigneeId = task.assigneeMember?._id || task.assigneeMember?.id;
    return assigneeId != null && String(assigneeId) === String(user.id || user._id);
  }
  if (task.assigneeType === "position") {
    const assigneeId = task.assigneePosition?._id || task.assigneePosition?.id;
    const positionId = user.position?._id || user.position?.id;
    return assigneeId != null && positionId != null && String(assigneeId) === String(positionId);
  }
  if (task.assigneeType === "department") {
    const assigneeId = task.assigneeDepartment?._id || task.assigneeDepartment?.id;
    const departmentId = user.department?._id || user.department?.id;
    return assigneeId != null && departmentId != null && String(assigneeId) === String(departmentId);
  }
  return false;
}

export function isOrgAdminForUser(user, orgData) {
  return !!user.position?.isAdmin ||
    String(orgData?.organization?.creator ?? orgData?.organization?.creator_id) === String(user.id || user._id);
}

export function canUserStartTask(task, user) {
  return isTaskAssigneeForUser(task, user);
}

export function canUserReviewTask(task, user, positions) {
  const userId = user.id || user._id;
  const submittedToId = task.submittedTo?._id || task.submittedTo?.id;
  return !!user.position?.isAdmin ||
    (submittedToId != null && userId != null && String(submittedToId) === String(userId)) ||
    isPositionAncestor(user.position?._id || user.position?.id, getTaskAssigneePositionId(task), positions);
}

export function getBoardColumns(orgData, user) {
  const columns = [];
  const assignedMemberIds = new Set();
  const userPositionId = user.position?.id || user.position?._id;
  for (const position of orgData?.positions || []) {
    if (!user.position?.isAdmin && isPositionAncestor(position._id, userPositionId, orgData?.positions || []))
      continue;
    const members = position.memberIds || [];
    for (const member of members) {
      const memberId = String(member._id || member.id);
      if (!memberId || assignedMemberIds.has(memberId)) continue;
      assignedMemberIds.add(memberId);
      columns.push([`member:${memberId}`, `${member.fullName} · ${position.name}`]);
    }
    if (members.length === 0) {
      columns.push([`position:${position._id}`, `Unassigned · ${position.name}`]);
    } else if (members.length > 1) {
      columns.push([`position:${position._id}`, `Team · ${position.name}`]);
    }
  }
  for (const department of orgData?.departments || []) {
    if (!user.position?.isAdmin && department.headPosition && isPositionAncestor(department.headPosition, userPositionId, orgData?.positions || []))
      continue;
    const members = department.members || [];
    if (members.length === 0) {
      columns.push([`department:${department._id}`, `Unassigned · ${department.name}`]);
    } else if (members.length > 1) {
      columns.push([`department:${department._id}`, `Department · ${department.name}`]);
    }
  }
  return columns;
}

export function getTaskTargetColumnId(task, orgData) {
  if (task.status === "Submitted for Review") {
    const reviewerId = task.submittedTo?._id || task.submittedTo?.id || task.delegatedBy?._id || task.delegatedBy?.id;
    if (reviewerId != null && getBoardMember(reviewerId, orgData)) {
      return `member:${String(reviewerId)}`;
    }
    let reviewerPosId = task.submittedToPosition?._id || task.submittedToPosition?.id || task.delegatedPosition?._id || task.delegatedPosition?.id;
    if (!reviewerPosId) {
      const assigneePosId = getTaskAssigneePositionId(task);
      const assigneePos = orgData?.positions?.find(p => String(p._id) === String(assigneePosId));
      reviewerPosId = assigneePos?.parent ?? null;
    }
    if (reviewerPosId != null) {
      const reviewerPos = orgData?.positions?.find(p => String(p._id) === String(reviewerPosId));
      if (reviewerPos && (reviewerPos.memberIds || []).length === 1) {
        const onlyMember = reviewerPos.memberIds[0];
        return `member:${String(onlyMember._id || onlyMember.id)}`;
      }
      return `position:${String(reviewerPosId)}`;
    }
  }
  if (task.assigneeType === "member" && task.assigneeMember?._id) {
    return `member:${String(task.assigneeMember._id)}`;
  }
  if (task.assigneeType === "position" && task.assigneePosition?._id) {
    const position = orgData?.positions?.find(item => String(item._id) === String(task.assigneePosition._id));
    if (position && (position.memberIds || []).length === 1) {
      const onlyMember = position.memberIds[0];
      return `member:${String(onlyMember._id || onlyMember.id)}`;
    }
    return `position:${String(task.assigneePosition._id)}`;
  }
  if (task.assigneeType === "department" && task.assigneeDepartment?._id) {
    const department = orgData?.departments?.find(item => String(item._id) === String(task.assigneeDepartment._id));
    if (department && (department.members || []).length === 1) {
      const onlyMember = department.members[0];
      return `member:${String(onlyMember._id || onlyMember.id)}`;
    }
    return `department:${String(task.assigneeDepartment._id)}`;
  }
  return null;
}

export function getTasksForBoardColumn(tasks, columnId, orgData) {
  return tasks.filter(task => getTaskTargetColumnId(task, orgData) === columnId);
}
