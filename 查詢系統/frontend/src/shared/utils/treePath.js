function getNodeCode(node) {
  return String(node?.code || "").trim();
}

export function findNodePath(treeData = [], targetCode = "") {
  const code = String(targetCode || "").trim();
  if (!code) return [];

  function dfs(nodes, path = []) {
    for (const node of nodes || []) {
      const nextPath = [...path, node];

      if (getNodeCode(node) === code) {
        return nextPath;
      }

      if (Array.isArray(node.children) && node.children.length > 0) {
        const found = dfs(node.children, nextPath);
        if (found.length > 0) return found;
      }
    }

    return [];
  }

  return dfs(treeData, []);
}