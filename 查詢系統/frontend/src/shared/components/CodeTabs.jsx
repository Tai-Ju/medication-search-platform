import "../../styles/components.css";

export default function CodeTabs({ activeTab, setActiveTab, tabs = [] }) {
  if (!Array.isArray(tabs) || tabs.length === 0) {
    return null;
  }

  return (
    <div className="code-tabs">
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          className={`code-tab ${activeTab === tab ? "active" : ""}`}
          onClick={() => setActiveTab(tab)}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}