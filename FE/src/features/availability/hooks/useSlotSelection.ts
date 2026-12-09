import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';

export interface SlotSelectionOptions<TSlot> {
  /** A different court/week starts an independent selection. */
  scope?: string;
  getKey: (slot: TSlot) => string;
  isSelectable: (slot: TSlot) => boolean;
  isAdjacent: (a: TSlot, b: TSlot) => boolean; // a.endAt === b.startAt và cùng ngày hoạt động
  max: number; // MAX_SLOTS_PER_BOOKING
  maxExceededMessage?: (max: number) => string;
}

export function useSlotSelection<TSlot>(options: SlotSelectionOptions<TSlot>): {
  selected: readonly TSlot[];
  isSelected: (slot: TSlot) => boolean;
  toggle: (slot: TSlot) => void;
  replaceSelection: (slots: readonly TSlot[]) => void;
  clear: () => void;
  error: string | null;
} {
  const [selected, setSelected] = useState<readonly TSlot[]>([]);
  const [maxExceeded, setMaxExceeded] = useState(false);
  const [previousScope, setPreviousScope] = useState(options.scope);
  if (previousScope !== options.scope) {
    setPreviousScope(options.scope);
    setSelected([]);
    setMaxExceeded(false);
  }

  const optionsRef = useRef(options);
  useLayoutEffect(() => {
    optionsRef.current = options;
  }, [options]);
  const { getKey } = options;

  // Map khóa của các ô đã chọn để tra cứu O(1)
  const selectedKeys = useMemo(() => {
    return new Set(selected.map((s) => getKey(s)));
  }, [selected, getKey]);

  // Bọc useCallback để các ô SlotCell (React.memo) không re-render thừa khi truyền callback
  const isSelected = useCallback(
    (slot: TSlot): boolean => {
      return selectedKeys.has(optionsRef.current.getKey(slot));
    },
    [selectedKeys],
  );

  // Bọc useCallback để giữ tham chiếu hàm onClick ổn định cho từng SlotCell được memo hóa
  const toggle = useCallback((slot: TSlot) => {
    const { getKey, isSelectable, isAdjacent, max } = optionsRef.current;
    if (!isSelectable(slot)) {
      return;
    }

    const targetKey = getKey(slot);

    setSelected((prev) => {
      if (prev.length === 0) {
        setMaxExceeded(false);
        return [slot];
      }

      const first = prev[0];
      const last = prev[prev.length - 1];
      const firstKey = getKey(first);
      const lastKey = getKey(last);

      // Bấm ô ở đầu dải -> bỏ ô đầu
      if (targetKey === firstKey) {
        setMaxExceeded(false);
        return prev.slice(1);
      }

      // Bấm ô ở cuối dải -> bỏ ô cuối
      if (targetKey === lastKey) {
        setMaxExceeded(false);
        return prev.slice(0, -1);
      }

      // Nối vào trước đầu dải
      if (isAdjacent(slot, first)) {
        if (prev.length >= max) {
          setMaxExceeded(true);
          return prev;
        }
        setMaxExceeded(false);
        return [slot, ...prev];
      }

      // Nối vào sau cuối dải
      if (isAdjacent(last, slot)) {
        if (prev.length >= max) {
          setMaxExceeded(true);
          return prev;
        }
        setMaxExceeded(false);
        return [...prev, slot];
      }

      // Bấm ô không liền kề (hoặc nằm giữa dải) -> bắt đầu dải mới từ ô vừa bấm
      setMaxExceeded(false);
      return [slot];
    });
  }, []);

  const replaceSelection = useCallback((slots: readonly TSlot[]) => {
    const { isSelectable, max } = optionsRef.current;
    const valid = slots.filter((slot) => isSelectable(slot)).slice(0, max);
    setSelected(valid);
    setMaxExceeded(false);
  }, []);

  const clear = useCallback(() => {
    setSelected([]);
    setMaxExceeded(false);
  }, []);

  const error = maxExceeded
    ? options.maxExceededMessage
      ? options.maxExceededMessage(options.max)
      : `Chỉ được chọn tối đa ${options.max} khung giờ liên tiếp.`
    : null;

  return {
    selected,
    isSelected,
    toggle,
    replaceSelection,
    clear,
    error,
  };
}
