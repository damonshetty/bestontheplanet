namespace BestOnThePlanet.Mcp.Core;

public sealed class RateLimiter
{
    private readonly int _limit;
    private readonly long _windowMs;
    private readonly TimeProvider _time;
    private readonly object _gate = new();
    private readonly Queue<long> _hits = new();

    public RateLimiter(int limit, TimeSpan window, TimeProvider time)
    {
        if (limit < 1) throw new ArgumentOutOfRangeException(nameof(limit));
        if (window <= TimeSpan.Zero) throw new ArgumentOutOfRangeException(nameof(window));
        _limit = limit;
        _windowMs = (long)window.TotalMilliseconds;
        _time = time;
    }

    public int Limit => _limit;

    public bool TryAcquire()
    {
        var now = _time.GetUtcNow().ToUnixTimeMilliseconds();
        lock (_gate)
        {
            var cutoff = now - _windowMs;
            while (_hits.Count > 0 && _hits.Peek() <= cutoff) _hits.Dequeue();
            if (_hits.Count >= _limit) return false;
            _hits.Enqueue(now);
            return true;
        }
    }
}
