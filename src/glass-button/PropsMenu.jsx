const MODE_OPTIONS = ["standard", "polar", "prominent", "shader"];

function formatToggleLabel(value) {
  return value ? "On" : "Off";
}

export function PropsMenu({ controls, onChange, onClose, onReset, open, placement, value }) {
  return (
    <div className={`glass-button-demo__menu ${open ? "is-open" : ""} placement-${placement}`} aria-hidden={open ? "false" : "true"}>
      <div className="glass-button-demo__menu-card">
        <div className="glass-button-demo__menu-header">
          <div>
            <p>Liquid Glass</p>
            <h2>Button Controls</h2>
          </div>
          <button className="glass-button-demo__icon-button" onClick={onClose} type="button"><span aria-hidden="true">×</span></button>
        </div>
        <div className="glass-button-demo__control-list">
          {controls.map((control) => (
            <label className="glass-button-demo__control" key={control.key}>
              <span className="glass-button-demo__control-row">
                <span>{control.label}</span>
                <strong>{control.formatValue(value[control.key])}</strong>
              </span>
              <input max={control.max} min={control.min} onInput={(event) => onChange(control.key, Number(event.currentTarget.value))} step={control.step} type="range" value={value[control.key]} />
            </label>
          ))}
          <label className="glass-button-demo__control glass-button-demo__toggle-row">
            <span className="glass-button-demo__control-row">
              <span>Over Light</span>
              <strong>{formatToggleLabel(value.overLight)}</strong>
            </span>
            <button className={`glass-button-demo__toggle ${value.overLight ? "is-on" : ""}`} onClick={() => onChange("overLight", !value.overLight)} type="button"><span /></button>
          </label>
          <div className="glass-button-demo__control">
            <span className="glass-button-demo__control-row">
              <span>Mode</span>
              <strong>{value.mode}</strong>
            </span>
            <div className="glass-button-demo__segment-group">
              {MODE_OPTIONS.map((option) => (
                <button className={option === value.mode ? "is-active" : ""} key={option} onClick={() => onChange("mode", option)} type="button">{option}</button>
              ))}
            </div>
          </div>
        </div>
        <div className="glass-button-demo__menu-actions">
          <button className="glass-button-demo__secondary-button" onClick={onReset} type="button">Reset</button>
        </div>
      </div>
    </div>
  );
}
