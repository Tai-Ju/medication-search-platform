export function getNodeLabel(node) {
  return (
    node?.label ||
    node?.zh ||
    node?.name_zh ||
    node?.title ||
    node?.name ||
    node?.text ||
    node?.en ||
    node?.name_en ||
    ''
  );
}
