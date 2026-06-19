import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiRequest, request } from '../utils/request';
import { showAlert } from '../utils/alert';
import { DatePickerWheel, TimePickerWheel } from '../components/WheelPicker';
import './Editor.css';

const TYPE_OPTIONS = [
  { key: 'text', label: '普通文本', icon: '文' },
  { key: 'flow', label: '工作流', icon: '流' }
];

const CRON_PRESETS = [
  { label: '每天 08:00', value: '0 0 8 * * ?' },
  { label: '工作日 09:00', value: '0 0 9 ? * MON-FRI' },
  { label: '每周一 10:00', value: '0 0 10 ? * MON' },
  { label: '每月 1 日', value: '0 0 9 1 * ?' }
];

function pad2(value) {
  return value < 10 ? `0${value}` : String(value);
}

function getToday() {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function getCurrentTime() {
  const now = new Date();
  return `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
}

function createField(name, value) {
  return {
    key: `field-${Date.now()}-${Math.random()}`,
    name: name || 'data',
    value: value || ''
  };
}

function createDefaultForm() {
  return {
    id: '',
    title: '喝水提醒',
    type: 'text',
    cron: '0 0 8 * * ?',
    data: '喝水、提交周报、账单到期',
    exeCode: '',
    dataField: 'data',
    fields: [createField('data', '喝水、提交周报、账单到期')],
    enabled: true
  };
}

const PAYLOAD_FIELD_BLACKLIST = [
  'id', 'title', 'type', 'enabled', 'deleted', 'cron', 'corn',
  'exeCode', 'dataField', 'testDate', 'fields', 'updatedAt'
];

function isPayloadFieldName(name) {
  return PAYLOAD_FIELD_BLACKLIST.indexOf(name) < 0;
}

function parseSample(sample) {
  if (!sample) return {};
  if (typeof sample === 'object') return sample;
  try { return JSON.parse(sample); } catch { return {}; }
}

function stringifySampleValue(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2);
}

function parseData(value) {
  try { return JSON.parse(value); } catch { return value; }
}

export default function Editor() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const pendingEditId = searchParams.get('id') ? decodeURIComponent(searchParams.get('id')) : '';

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testPassed, setTestPassed] = useState(false);
  const [testedCron, setTestedCron] = useState('');
  const [execCodeOptions, setExecCodeOptions] = useState([]);
  const [selectedExecCodeTitle, setSelectedExecCodeTitle] = useState('');
  const [editingId, setEditingId] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [reminders, setReminders] = useState([]);
  const [form, setForm] = useState(createDefaultForm());
  const [fieldSectionTitle, setFieldSectionTitle] = useState('提醒字段');
  const [showFieldEditor, setShowFieldEditor] = useState(true);
  const [showAddFieldButton, setShowAddFieldButton] = useState(true);
  const [fieldEmptyText, setFieldEmptyText] = useState('');
  const [testDate, setTestDate] = useState(getToday());
  const [testTime, setTestTime] = useState(getCurrentTime());
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [previewJson, setPreviewJson] = useState('');
  const [showCronPreviewDialog, setShowCronPreviewDialog] = useState(false);
  const [cronPreview, setCronPreview] = useState({ valid: false, message: '', nextTimes: [] });
  const [previewingCron, setPreviewingCron] = useState(false);

  const fieldDraftRef = useRef({});
  const jsonFieldDraftRef = useRef({});
  const cronPreviewTimerRef = useRef(null);
  const pendingCronPreviewRef = useRef('');
  const execCodeSampleSeqRef = useRef(0);
  const formRef = useRef(form);

  // Keep formRef in sync with the latest form state
  useEffect(() => {
    formRef.current = form;
  }, [form]);

  // Helper functions
  const getExecCodeOption = useCallback((code) => {
    return execCodeOptions.find(item => item.code === code) || null;
  }, [execCodeOptions]);

  const createFieldsFromSample = useCallback((sample) => {
    const value = parseSample(sample);
    if (!value || Array.isArray(value) || typeof value !== 'object') return [];
    return Object.keys(value)
      .filter(name => isPayloadFieldName(name))
      .map(name => createField(name, stringifySampleValue(value[name])));
  }, []);

  const createFieldsFromTemplates = useCallback((fields) => {
    return (fields || []).map(item => createField(item.name, item.value || ''));
  }, []);

  const createFieldsFromExecutionOption = useCallback((option) => {
    if (!option) return [];
    const sampleFields = createFieldsFromSample(option.sample);
    if (sampleFields.length) return sampleFields;
    return createFieldsFromTemplates(option.fields);
  }, [createFieldsFromSample, createFieldsFromTemplates]);

  const normalizeFieldList = useCallback((formItem) => {
    const source = Array.isArray(formItem.fields) ? formItem.fields : [];
    const fields = source
      .map(item => createField((item.name || '').trim(), item.value || ''))
      .filter(item => item.name || item.value);
    if (fields.length) return fields;
    // Fallback
    if (formItem.type === 'flow') {
      const option = getExecCodeOption(formItem.exeCode);
      return createFieldsFromExecutionOption(option);
    }
    return [createField(formItem.dataField || 'data', formItem.data || '')];
  }, [getExecCodeOption, createFieldsFromExecutionOption]);

  const hasConfiguredFields = useCallback((formItem) => {
    return Array.isArray(formItem.fields) && formItem.fields.some(item => item && ((item.name || '').trim() || item.value));
  }, []);

  const getFieldState = useCallback((formItem) => {
    if (formItem.type === 'flow') {
      const option = getExecCodeOption(formItem.exeCode);
      const templateFields = createFieldsFromExecutionOption(option);
      return {
        title: '填充字段',
        showEditor: templateFields.length > 0 || hasConfiguredFields(formItem),
        emptyText: '该工作流无需填充字段'
      };
    }
    return { title: '提醒字段', showEditor: true, emptyText: '' };
  }, [getExecCodeOption, createFieldsFromExecutionOption, hasConfiguredFields]);

  const normalizeForm = useCallback((formItem) => {
    const fields = normalizeFieldList(formItem)
      .map(item => ({ name: (item.name || '').trim(), value: item.value || '' }))
      .filter(item => item.name);
    const firstField = fields[0] || { name: 'data', value: '' };
    return {
      id: formItem.id || editingId || '',
      title: (formItem.title || '').trim(),
      type: formItem.type || 'text',
      cron: (formItem.cron || '').trim(),
      data: (firstField.value || '').trim(),
      exeCode: (formItem.exeCode || '').trim(),
      dataField: (firstField.name || 'data').trim(),
      fields,
      enabled: !!formItem.enabled
    };
  }, [editingId, normalizeFieldList]);

  const buildPayload = useCallback((normalizedForm) => {
    const payload = {};
    if (normalizedForm.cron) payload.cron = normalizedForm.cron;
    if (normalizedForm.type === 'flow') payload.exeCode = normalizedForm.exeCode;
    (normalizedForm.fields || []).forEach(field => {
      if (field.name) payload[field.name] = parseData(field.value || '');
    });
    return payload;
  }, []);

  const ensureFieldsForCurrentSelection = useCallback((formItem) => {
    if (!formItem || formItem.type !== 'flow' || hasConfiguredFields(formItem)) return formItem;
    const option = getExecCodeOption(formItem.exeCode);
    const fields = createFieldsFromExecutionOption(option);
    if (!fields.length) return formItem;
    return { ...formItem, fields };
  }, [getExecCodeOption, createFieldsFromExecutionOption, hasConfiguredFields]);

  const refreshPreview = useCallback((formItem, options = {}) => {
    const currentForm = ensureFieldsForCurrentSelection(formItem);
    const normalized = normalizeForm(currentForm);
    const payload = buildPayload(normalized);
    const fieldState = getFieldState(currentForm);

    setForm(currentForm);
    setPreviewJson(JSON.stringify([payload], null, 2));
    setFieldSectionTitle(fieldState.title);
    setShowFieldEditor(fieldState.showEditor);
    setShowAddFieldButton(fieldState.showEditor && currentForm.type !== 'flow');
    setFieldEmptyText(fieldState.emptyText);

    if (!options.keepTestPassed) {
      setTestPassed(false);
      setTestedCron('');
    }

    // Schedule cron preview
    const cron = (currentForm.cron || '').trim();
    if (cronPreviewTimerRef.current) {
      clearTimeout(cronPreviewTimerRef.current);
      cronPreviewTimerRef.current = null;
    }
    if (!cron) {
      pendingCronPreviewRef.current = '';
      setPreviewingCron(false);
      setCronPreview({ valid: false, message: '请先填写 Cron 表达式', nextTimes: [] });
      return;
    }
    pendingCronPreviewRef.current = cron;
    cronPreviewTimerRef.current = setTimeout(() => fetchCronPreview(cron), 300);
  }, [ensureFieldsForCurrentSelection, normalizeForm, buildPayload, getFieldState]);

  const toEditorForm = useCallback((item) => {
    return {
      ...createDefaultForm(),
      ...item,
      fields: normalizeFieldList(item)
    };
  }, [normalizeFieldList]);

  // Fetch dashboard
  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await apiRequest({ path: '/api/reminders', method: 'GET' });
      const dashboard = payload.data || {};
      const newReminders = Array.isArray(dashboard.items) ? dashboard.items : [];
      setReminders(newReminders);

      // Apply pending edit
      if (pendingEditId) {
        const target = newReminders.find(item => item.id === pendingEditId);
        if (target) {
          setEditingId(target.id);
          setIsEditing(true);
          const editorForm = toEditorForm(target);
          setForm(editorForm);
          refreshPreview(editorForm);
        }
      }

      // Fetch exec codes
      fetchExecCodes();
    } catch {
      applyExecCodeOptions([]);
    } finally {
      setLoading(false);
    }
  }, [pendingEditId, toEditorForm, refreshPreview]);

  const fetchExecCodes = async () => {
    try {
      const payload = await apiRequest({ path: '/api/reminders/exe-codes', method: 'GET' });
      const options = Array.isArray(payload.data) ? payload.data : [];
      const execCodeOpts = options
        .filter(item => item && item.code)
        .map(item => ({
          code: item.code,
          name: item.name || item.title || item.code,
          title: item.title || item.name || item.code,
          sample: item.sample || '{}',
          fields: createFieldsFromExecutionOption(item)
        }));
      applyExecCodeOptions(execCodeOpts);
    } catch {
      applyExecCodeOptions([]);
    }
  };

  const applyExecCodeOptions = (execCodeOpts) => {
    setExecCodeOptions(execCodeOpts);
    // Use formRef to avoid stale closure over `form`
    const currentForm = formRef.current;
    const currentCode = currentForm.exeCode;
    const matched = execCodeOpts.some(item => item.code === currentCode);
    const nextCode = matched ? currentCode : (execCodeOpts[0] ? execCodeOpts[0].code : '');
    const nextOption = execCodeOpts.find(item => item.code === nextCode);
    const newForm = { ...currentForm, exeCode: nextCode };
    if (newForm.type === 'flow' && !matched && nextOption) {
      newForm.title = nextOption.title;
      newForm.fields = createFieldsFromExecutionOption(nextOption);
    } else if (newForm.type === 'flow' && nextOption && !hasConfiguredFields(newForm)) {
      newForm.fields = createFieldsFromExecutionOption(nextOption);
    }
    setSelectedExecCodeTitle(nextOption ? nextOption.title : '');
    setForm(newForm);
    refreshPreview(newForm);
  };

  useEffect(() => {
    fetchDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Event handlers
  const selectType = (type) => {
    if (isEditing) {
      showAlert('编辑时不能修改提醒类型');
      return;
    }
    const newForm = { ...form, type };
    if (type === 'flow') {
      const option = getExecCodeOption(form.exeCode) || getExecCodeOption(execCodeOptions[0]?.code);
      if (option) {
        newForm.exeCode = option.code;
        newForm.title = option.title;
        newForm.fields = createFieldsFromExecutionOption(option);
      }
      setSelectedExecCodeTitle(option ? option.title : '');
    } else {
      newForm.exeCode = '';
      newForm.fields = [createField('data', '')];
      setSelectedExecCodeTitle('');
    }
    setForm(newForm);
    refreshPreview(newForm);
  };

  const handleFieldChange = (field, value) => {
    fieldDraftRef.current[field] = value;
  };

  const handleJsonFieldChange = (index, field, value) => {
    jsonFieldDraftRef.current[`${index}:${field}`] = value;
  };

  const commitDraftInputs = (options = {}) => {
    const fieldDraft = fieldDraftRef.current;
    const jsonFieldDraft = jsonFieldDraftRef.current;
    const fieldKeys = Object.keys(fieldDraft);
    const jsonKeys = Object.keys(jsonFieldDraft);

    if (!fieldKeys.length && !jsonKeys.length) {
      return form;
    }

    let newForm = { ...form };
    let changed = false;

    fieldKeys.forEach(field => {
      const value = fieldDraft[field];
      if ((newForm[field] || '') !== (value || '')) {
        newForm[field] = value;
        changed = true;
      }
    });

    if (jsonKeys.length) {
      const fields = normalizeFieldList(newForm).map(item => ({ ...item }));
      jsonKeys.forEach(key => {
        const parts = key.split(':');
        const index = Number(parts[0]);
        const field = parts[1];
        if (!fields[index] || !field) return;
        const value = jsonFieldDraft[key];
        if ((fields[index][field] || '') !== (value || '')) {
          fields[index][field] = value;
          changed = true;
        }
      });
      newForm.fields = fields;
    }

    fieldDraftRef.current = {};
    jsonFieldDraftRef.current = {};

    if (changed) {
      if (!options.invalidateTest !== false) {
        setTestPassed(false);
        setTestedCron('');
      }
      setForm(newForm);
      if (!options.refresh !== false) {
        refreshPreview(newForm, options.previewOptions || {});
      }
    }
    return newForm;
  };

  const addJsonField = () => {
    if (form.type === 'flow') return;
    const fields = [...normalizeFieldList(form), createField('', '')];
    const newForm = { ...form, fields };
    setForm(newForm);
    refreshPreview(newForm);
  };

  const removeJsonField = (index) => {
    const fields = normalizeFieldList(form).filter((_, i) => i !== index);
    const fallbackFields = form.type === 'flow'
      ? createFieldsFromExecutionOption(getExecCodeOption(form.exeCode))
      : [createField(form.dataField || 'data', form.data || '')];
    const newForm = { ...form, fields: fields.length ? fields : fallbackFields };
    setForm(newForm);
    refreshPreview(newForm);
  };

  const changeExecCode = (code) => {
    if (isEditing) {
      showAlert('编辑时不能修改执行编码');
      return;
    }
    const option = execCodeOptions.find(item => item.code === code);
    if (!option) return;
    const newForm = {
      ...form,
      title: option.title,
      exeCode: option.code,
      type: 'flow',
      fields: createFieldsFromExecutionOption(option)
    };
    setSelectedExecCodeTitle(option.title);
    setForm(newForm);
    refreshPreview(newForm);
    fetchExecCodeSample(option.code);
  };

  const fetchExecCodeSample = (code) => {
    const seq = ++execCodeSampleSeqRef.current;
    apiRequest({ path: `/api/reminders/exe-codes/${encodeURIComponent(code)}/sample`, method: 'GET' })
      .then(payload => {
        if (seq !== execCodeSampleSeqRef.current) return;
        const data = payload.data || {};
        const sample = data.sample || '{}';
        const fields = createFieldsFromSample(sample);
        setExecCodeOptions(prev => prev.map(item => {
          if (item.code !== code) return item;
          return { ...item, sample, fields };
        }));
        // Use formRef to avoid stale closure
        const currentForm = formRef.current;
        const newForm = { ...currentForm, fields };
        setForm(newForm);
        refreshPreview(newForm);
      })
      .catch(() => {});
  };

  const selectCronPreset = (value) => {
    const newForm = { ...form, cron: value };
    setForm(newForm);
    refreshPreview(newForm);
  };

  const showCronPreview = () => {
    const cron = (form.cron || '').trim();
    if (!cron) {
      showAlert('请先填写 Cron 表达式');
      return;
    }
    pendingCronPreviewRef.current = cron;
    fetchCronPreview(cron, { showDialog: true });
  };

  const fetchCronPreview = (cron, options = {}) => {
    const expectedCron = cron;
    setPreviewingCron(true);
    request({
      path: '/api/reminders/cron/preview',
      method: 'POST',
      data: { cron },
      success: (res) => {
        if (expectedCron !== pendingCronPreviewRef.current) return;
        const data = res && res.data && res.data.data ? res.data.data : {};
        const preview = {
          valid: !!data.valid,
          message: data.message || '无法计算生效时间',
          nextTimes: Array.isArray(data.nextTimes) ? data.nextTimes : []
        };
        setCronPreview(preview);
        if (options.showDialog) setShowCronPreviewDialog(true);
      },
      fail: () => {
        if (expectedCron !== pendingCronPreviewRef.current) return;
        const preview = { valid: false, message: '无法计算生效时间', nextTimes: [] };
        setCronPreview(preview);
        if (options.showDialog) setShowCronPreviewDialog(true);
      },
      complete: () => {
        if (expectedCron === pendingCronPreviewRef.current) setPreviewingCron(false);
      }
    });
  };

  const saveReminder = async () => {
    if (saving) return;
    const currentForm = form;
    const normalized = normalizeForm(currentForm);
    if (!normalized.title || !normalized.cron) {
      showAlert('请补全名称和 Cron');
      return;
    }
    if (normalized.type === 'flow' && !normalized.exeCode) {
      showAlert('请选择执行编码');
      return;
    }
    if (!testPassed || (form.cron || '').trim() !== (testedCron || '').trim()) {
      showAlert('表达式变更后需重新测试');
      return;
    }

    setSaving(true);
    setLoading(true);
    try {
      const payload = await apiRequest({
        path: editingId ? `/api/reminders/${editingId}` : '/api/reminders',
        method: editingId ? 'PUT' : 'POST',
        data: normalized
      });
      const data = payload.data || {};
      const saved = data.item || null;
      if (saved && saved.id) {
        setEditingId(saved.id);
        setIsEditing(true);
        const editorForm = toEditorForm(saved);
        setForm(editorForm);
        refreshPreview(editorForm, { keepTestPassed: true });
      }
      showAlert('已保存');
      setTimeout(() => navigate(-1), 350);
    } catch {
      showAlert('保存失败');
    } finally {
      setSaving(false);
      setLoading(false);
    }
  };

  const resetForm = () => {
    if (isEditing) {
      const target = reminders.find(item => item.id === editingId);
      if (!target) {
        showAlert('未找到原配置');
        return;
      }
      const editorForm = toEditorForm(target);
      setForm(editorForm);
      setTestedCron('');
      refreshPreview(editorForm);
      return;
    }
    const newForm = createDefaultForm();
    setEditingId('');
    setIsEditing(false);
    setForm(newForm);
    setTestedCron('');
    refreshPreview(newForm);
  };

  const testSend = async () => {
    const normalized = normalizeForm(form);
    if (normalized.type === 'flow' && !normalized.exeCode) {
      showAlert('请选择执行编码');
      return;
    }
    setTestPassed(false);
    setTestedCron('');
    normalized.testDate = `${testDate} ${testTime}`;
    setLoading(true);
    try {
      const payload = await apiRequest({ path: '/api/reminders/test', method: 'POST', data: normalized });
      const data = payload.data || {};
      if (data.sent) {
        setTestPassed(true);
        setTestedCron(form.cron);
        showAlert('已发送测试提醒');
      } else {
        setTestPassed(false);
        setTestedCron('');
        showAlert(data.matched === false ? '测试日期未命中' : (data.message || '测试发送失败'));
      }
    } catch {
      showAlert('测试发送失败');
    } finally {
      setLoading(false);
    }
  };

  const copyPreview = () => {
    const normalized = normalizeForm(form);
    const json = JSON.stringify([buildPayload(normalized)], null, 2);
    navigator.clipboard.writeText(json).then(() => showAlert('JSON 已复制'));
  };

return (
<div className="page editor-page">
      {loading && (
        <div className="loading-mask">
          <div className="loading-card">
            <div className="loading-spinner"></div>
            <span className="loading-text">加载中</span>
          </div>
        </div>
      )}

      <div className="editor">
        <div className="field">
          <span className="field-label">提醒名称</span>
          <input
            className="input"
            value={form.title}
            onChange={(e) => {
              const newForm = { ...form, title: e.target.value };
              setForm(newForm);
              setTestPassed(false);
              setTestedCron('');
            }}
            placeholder="例如：账单到期"
          />
        </div>

        <div className="field">
          <span className="field-label">提醒类型</span>
          <div className={`segments ${isEditing ? 'locked' : ''}`}>
            {TYPE_OPTIONS.map(opt => (
              <div
                key={opt.key}
                className={`segment ${form.type === opt.key ? 'selected' : ''} ${isEditing ? 'disabled' : ''}`}
                onClick={() => !isEditing && selectType(opt.key)}
              >
                <span className="segment-icon">{opt.icon}</span>
                <span className="segment-label">{opt.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="field">
          <div className="label-row">
            <span className="field-label">Cron 表达式</span>
            <span className="hint">Quartz</span>
          </div>
          <div className="cron-input-row">
            <input
              className="input mono cron-input"
              value={form.cron}
              onChange={(e) => {
                const newForm = { ...form, cron: e.target.value };
                setForm(newForm);
                setTestPassed(false);
                setTestedCron('');
                // Schedule cron preview
                const cron = (e.target.value || '').trim();
                if (cronPreviewTimerRef.current) clearTimeout(cronPreviewTimerRef.current);
                if (!cron) {
                  pendingCronPreviewRef.current = '';
                  setCronPreview({ valid: false, message: '请先填写 Cron 表达式', nextTimes: [] });
                  return;
                }
                pendingCronPreviewRef.current = cron;
                cronPreviewTimerRef.current = setTimeout(() => fetchCronPreview(cron), 300);
              }}
              placeholder="0 0 8 * * ?"
            />
            <div className="cron-preview-button" onClick={showCronPreview}>
              <span>后续生效时间</span>
            </div>
          </div>
          <div className="preset-scroll">
            {CRON_PRESETS.map(preset => (
              <button
                key={preset.value}
                className={`preset ${form.cron === preset.value ? 'selected' : ''}`}
                onClick={() => selectCronPreset(preset.value)}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field-label">测试时间</span>
          <div className="datetime-row">
            <div
              className="datetime-input date-trigger"
              onClick={() => setShowDatePicker(true)}
            >
              {testDate || '选择日期'}
            </div>
            <div
              className="datetime-input time date-trigger"
              onClick={() => setShowTimePicker(true)}
            >
              {testTime || '选择时间'}
            </div>
          </div>
          {showDatePicker && (
            <DatePickerWheel
              value={testDate}
              onChange={v => setTestDate(v)}
              onConfirm={v => { setTestDate(v); setShowDatePicker(false); setTestPassed(false); setTestedCron(''); }}
              onCancel={() => setShowDatePicker(false)}
              title="选择测试日期"
            />
          )}
          {showTimePicker && (
            <TimePickerWheel
              value={testTime}
              onChange={v => setTestTime(v)}
              onConfirm={v => { setTestTime(v); setShowTimePicker(false); setTestPassed(false); setTestedCron(''); }}
              onCancel={() => setShowTimePicker(false)}
              title="选择测试时间"
            />
          )}
        </div>

        {form.type === 'flow' && (
          <div className="field">
            <span className="field-label">执行编码</span>
            {execCodeOptions.length ? (
              <div className={`exec-picker ${isEditing ? 'locked' : ''}`}>
                <select
                  className="exec-select"
                  value={form.exeCode}
                  disabled={isEditing}
                  onChange={(e) => changeExecCode(e.target.value)}
                >
                  {execCodeOptions.map(opt => (
                    <option key={opt.code} value={opt.code}>{opt.title}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="inline-empty">暂无可用执行编码</div>
            )}
          </div>
        )}

        <div className="field">
          <span className="field-label">{fieldSectionTitle}</span>
          {showFieldEditor ? (
            <div className="json-field-list">
              {form.fields.map((fieldItem, index) => (
                <div key={fieldItem.key || index} className="json-field">
                  <div className="field-name-row">
                    <input
                      className="input mono field-name-input"
                      value={fieldItem.name}
                      onChange={(e) => {
                        const newFields = [...form.fields];
                        newFields[index] = { ...newFields[index], name: e.target.value };
                        const newForm = { ...form, fields: newFields };
                        setForm(newForm);
                        setTestPassed(false);
                        setTestedCron('');
                      }}
                      placeholder="字段名，如 data"
                    />
                    {form.fields.length > 1 && (
                      <button className="icon-button danger" onClick={() => removeJsonField(index)}>删除</button>
                    )}
                  </div>
                  <textarea
                    className="textarea field-value"
                    value={fieldItem.value}
                    onChange={(e) => {
                      const newFields = [...form.fields];
                      newFields[index] = { ...newFields[index], value: e.target.value };
                      const newForm = { ...form, fields: newFields };
                      setForm(newForm);
                      setTestPassed(false);
                      setTestedCron('');
                    }}
                    placeholder="字段值，可填文本或 JSON"
                    rows={3}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="inline-empty">{fieldEmptyText}</div>
          )}
          {showAddFieldButton && (
            <button className="add-field-button" onClick={addJsonField}>+ 新增字段</button>
          )}
        </div>

        <div className="json-panel">
          <div className="label-row">
            <span className="field-label">预览 JSON</span>
            <button className="copy" onClick={copyPreview}>复制</button>
          </div>
          <pre className="json">{previewJson}</pre>
        </div>
      </div>

      {/* Cron Preview Dialog */}
      {showCronPreviewDialog && (
        <div className="modal-mask" onClick={() => setShowCronPreviewDialog(false)}>
          <div className="cron-modal" onClick={e => e.stopPropagation()}>
            <div className="cron-modal-head">
              <div>
                <span className="cron-modal-title">后续生效时间</span>
                <span className="cron-modal-desc">当前 Cron 表达式的后续 7 次触发点</span>
              </div>
              <div className="modal-close" onClick={() => setShowCronPreviewDialog(false)}>×</div>
            </div>
            {cronPreview.nextTimes.length ? (
              <div className="cron-modal-list">
                {cronPreview.nextTimes.map((time, index) => (
                  <div key={index} className="cron-modal-item">
                    <span className="cron-modal-index">{index + 1}</span>
                    <span className="cron-modal-time">{time}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="cron-modal-empty">{cronPreview.message}</div>
            )}
          </div>
        </div>
      )}

      <div className="bottom-bar">
        <div className="bottom-button" onClick={resetForm}>重置</div>
        <div className="bottom-button" onClick={testSend}>测试发送</div>
        <div
          className={`bottom-button ${saving || !testPassed ? 'disabled' : ''}`}
          onClick={() => !saving && testPassed && saveReminder()}
        >
          {saving ? '保存中' : '保存'}
        </div>
      </div>
    </div>
  );
}
