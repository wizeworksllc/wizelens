namespace WizeLens.Hub;

/// <summary>The items waiting to go to the hub. Bounded: the oldest are dropped first.</summary>
internal sealed class HubQueue(int max)
{
    private readonly LinkedList<HubItem> _items = new();
    private readonly object _lock = new();
    private int _held;

    public long Dropped { get; private set; }

    public int Count
    {
        get
        {
            lock (_lock) return _items.Count;
        }
    }

    /// <summary>Items of the batch in flight: they count toward the bound, but are never dropped here.</summary>
    public int Held
    {
        get
        {
            lock (_lock) return _held;
        }
        set
        {
            lock (_lock) _held = value;
        }
    }

    public void Add(HubItem item)
    {
        lock (_lock)
        {
            _items.AddLast(item);
            Trim();
        }
    }

    public List<HubItem> Take(int count)
    {
        lock (_lock)
        {
            var taken = new List<HubItem>(Math.Min(count, _items.Count));
            while (taken.Count < count && _items.First is { } first)
            {
                taken.Add(first.Value);
                _items.RemoveFirst();
            }
            return taken;
        }
    }

    /// <summary>Puts items that could not be sent back at the front, in order.</summary>
    public void PutBack(List<HubItem> items)
    {
        lock (_lock)
        {
            for (var i = items.Count - 1; i >= 0; i--) _items.AddFirst(items[i]);
            Trim();
        }
    }

    /// <summary>Counts items the hub refused for good.</summary>
    public void Drop(int count)
    {
        lock (_lock) Dropped += count;
    }

    private void Trim()
    {
        while (_items.Count > 0 && _items.Count + _held > max)
        {
            _items.RemoveFirst();
            Dropped++;
        }
    }
}
