"""Render the original White Elm Foley and UI samples using Python and NumPy."""

from pathlib import Path
import argparse
import wave

import numpy as np


RATE = 48_000
AUDIO = Path(__file__).resolve().parents[1] / "public" / "assets" / "audio"
ORDER = (
    "button", "heartbeat", "heel-1", "heel-2", "heel-3", "door-open",
    "door-close", "crate-open", "crate-close", "crate-rummage", "window-climb",
)


def seconds(length):
    return np.arange(round(RATE * length)) / RATE


def add(dst, at, src, gain=1.0):
    start = round(at * RATE)
    end = min(dst.size, start + src.size)
    dst[start:end] += src[:end - start] * gain


def grain(rng, duration, low, high):
    n = round(duration * RATE)
    white = rng.standard_normal(n)
    frequency = np.fft.rfftfreq(n, 1 / RATE)
    band = (1 - np.exp(-(frequency / low)**2)) / (1 + (frequency / high)**4)
    result = np.fft.irfft(np.fft.rfft(white) * band, n)
    return result / (result.std() + 1e-12)


def decay(t, attack, tail):
    return (1 - np.exp(-t / attack)) * np.exp(-t / tail)


def burst(rng, duration, low, high, attack, tail):
    return grain(rng, duration, low, high) * decay(seconds(duration), attack, tail)


def resonances(duration, modes, attack=0.001):
    t = seconds(duration)
    output = np.zeros_like(t)
    for frequency, strength, tail in modes:
        output += strength * np.sin(2 * np.pi * frequency * t) * decay(t, attack, tail)
    return output


def scrape(rng, duration, start_pitch, end_pitch, dry=False):
    t = seconds(duration)
    progress = t / duration
    phrase = np.sin(np.pi * progress)**1.1
    wobble = 1 + 0.046 * np.sin(2 * np.pi * 12.1 * t) + 0.025 * np.sin(2 * np.pi * 29.5 * t)
    pitch = (start_pitch + (end_pitch - start_pitch) * progress**1.4) * wobble
    phase = np.cumsum(2 * np.pi * pitch / RATE)
    friction = 0.69 + 0.20 * np.sin(2 * np.pi * 17.5 * t) + 0.08 * np.sin(2 * np.pi * 34.2 * t)
    wood = 0.73 * np.sin(phase) + 0.24 * np.sin(phase * 2.02) + 0.13 * np.sin(phase * 3.02)
    air = grain(rng, duration, 290 if dry else 145, 4600 if dry else 2600)
    return phrase * friction * ((0.075 if dry else 0.20) * wood + 0.082 * air)


def hall(signal, strength=1.0):
    reflected = signal.copy()
    # These delays model early nearby surfaces. Keep the tail short enough for turn actions.
    for delay, level in ((0.013, .17), (.029, .105), (.043, -.055), (.072, .068), (.112, .037)):
        sample = round(delay * RATE)
        reflected[sample:] += strength * level * signal[:-sample]
    return reflected


def button(rng):
    sample = np.zeros(round(.13 * RATE))
    add(sample, .003, resonances(.095, [(615, .16, .016), (968, .24, .013), (1690, .072, .007)]))
    add(sample, .002, burst(rng, .040, 650, 4400, .00055, .004), .11)
    return sample


def heartbeat(rng):
    sample = np.zeros(round(.49 * RATE))
    add(sample,.012, resonances(.23, [(54, .47, .056), (85, .31, .037), (119, .17, .034), (174, .078, .026)], .013))
    add(sample,.016, burst(rng,.19, 44, 520,.020,.054), .13)
    add(sample,.156, resonances(.22, [(63, .41, .037), (106, .22, .036), (160, .13, .024), (234, .038, .019)], .012))
    add(sample,.164, burst(rng,.17, 62, 560,.014,.038), .09)
    return sample


def heel(rng, number):
    sample = np.zeros(round(.37 * RATE))
    base = (117, 136, 108)[number]
    snap = (2850, 2470, 3030)[number]
    toe = (.063, .058, .072)[number]
    add(sample,.008, resonances(.23, [(base,.36,.044), (base*1.83,.16,.029), (620,.12,.014), (snap,.23,.007)]))
    add(sample,.007, burst(rng,.068, 720, 7800, .00047, .007), .23)
    add(sample,toe, resonances(.14, [(base*.96,.15,.044),(833,.078,.010),(1500,.067,.008)]))
    add(sample,toe, burst(rng,.074, 400, 4650, .0025, .011), .13)
    return hall(sample, 1.05)


def latch(rng, duration=.14):
    sample = np.zeros(round(duration * RATE))
    add(sample,.006, burst(rng,.052, 1050, 7500,.00063,.006), .17)
    add(sample,.009, resonances(.11, [(880,.09,.023), (1945,.21,.016), (3315,.11,.008)]))
    add(sample,.055, resonances(.08, [(665,.12,.013), (2490,.085,.010)]))
    return sample


def door_open(rng):
    sample = np.zeros(round(.88 * RATE))
    add(sample,.011,latch(rng),.82)
    add(sample,.101, scrape(rng,.494,208,122),.90)
    add(sample,.432, scrape(rng,.234,362,194),.62)
    add(sample,.619, burst(rng,.14, 115, 1400, .009,.033),.13)
    return hall(sample,.78)


def door_close(rng):
    sample = np.zeros(round(.62 * RATE))
    add(sample,.003, scrape(rng,.235,174,255),.57)
    add(sample,.178, burst(rng,.23, 60, 1740, .001,.042),.36)
    add(sample,.181, resonances(.33, [(92,.48,.069),(152,.28,.046),(342,.16,.018),(1050,.09,.013)]))
    add(sample,.222, latch(rng),.74)
    return hall(sample,.86)


def crate_open(rng):
    sample = np.zeros(round(.69 * RATE))
    add(sample,.005,latch(rng),.52)
    add(sample,.096, scrape(rng,.36,362,158,True),1.35)
    add(sample,.19, resonances(.18, [(265,.11,.028),(434,.09,.021),(925,.07,.012)]))
    add(sample,.416, burst(rng,.155, 180, 5100,.003,.029),.21)
    add(sample,.48, resonances(.13, [(173,.19,.032),(392,.093,.023),(787,.11,.014)]))
    return hall(sample,.44)


def crate_close(rng):
    sample = np.zeros(round(.45 * RATE))
    add(sample,.006, scrape(rng,.155,390,240,True),.57)
    add(sample,.142, resonances(.237,[(130,.30,.051),(246,.27,.035),(618,.18,.019),(1480,.09,.013)]))
    add(sample,.139, burst(rng,.098, 330, 5100,.0015,.015),.28)
    add(sample,.194, latch(rng),.42)
    return hall(sample,.39)


def rummage(rng):
    sample = np.zeros(round(.53 * RATE))
    for at, duration, gain in ((.014,.15,.18),(.095,.123,.23),(.20,.17,.20),(.273,.13,.14),(.356,.13,.19)):
        t = seconds(duration)
        envelope = np.sin(np.pi * t / duration) ** 1.65
        add(sample, at, grain(rng,duration,250,2800)*envelope,gain)
    add(sample,.398, resonances(.08,[(312,.085,.027),(730,.11,.012)]))
    return sample


def climb(rng):
    sample = np.zeros(round(1.10 * RATE))
    add(sample,.013, latch(rng),.65)
    add(sample,.102, scrape(rng,.248,460,302,True),1.03)
    add(sample,.284, resonances(.17,[(230,.16,.05),(542,.15,.035),(1840,.051,.020)]))
    t = seconds(.60)
    air = grain(rng,.60,155,3600)
    add(sample,.291, air*np.sin(np.pi*t/.60)**2.6,.15)
    add(sample,.683, burst(rng,.265, 45, 1470,.011,.060),.19)
    add(sample,.704, resonances(.29,[(94,.20,.066),(147,.13,.048),(287,.055,.036)],.006))
    return hall(sample,.30)


def write_wav(path, signal, peak):
    path.parent.mkdir(parents=True, exist_ok=True)
    tail = min(round(.020 * RATE), signal.size)
    signal[-tail:] *= np.linspace(1, 0, tail)
    signal *= peak / max(np.abs(signal).max(), 1e-12)
    pcm = np.rint(signal * 32767).astype("<i2")
    with wave.open(str(path), "wb") as handle:
        handle.setparams((1, 2, RATE, 0, "NONE", "not compressed"))
        handle.writeframes(pcm.tobytes())
    return signal


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", type=Path, help="Write a single review WAV in sample order.")
    preview = parser.parse_args().preview
    sounds = (
        (button, .48), (heartbeat, .74),
        (lambda rng: heel(rng, 0), .78), (lambda rng: heel(rng, 1), .74), (lambda rng: heel(rng, 2), .73),
        (door_open, .71), (door_close, .84), (crate_open, .79), (crate_close, .77), (rummage, .65), (climb, .76),
    )
    samples = []
    for index, (name, (synthesize, peak)) in enumerate(zip(ORDER, sounds, strict=True)):
        rng = np.random.default_rng(71250 + index * 109)
        signal = write_wav(AUDIO / (name + ".wav"), synthesize(rng), peak)
        samples.append(signal)
        print(f"{name:<14} {signal.size / RATE:.2f}s  peak {np.abs(signal).max():.2f}")
    if preview:
        silence = np.zeros(round(.30 * RATE))
        preview_samples = [silence]
        for index, signal in enumerate(samples):
            preview_samples += [signal * (.62 if index == 0 else .9), silence]
            if ORDER[index] == "heartbeat":
                preview_samples += [signal * .88, silence]
        write_wav(preview, np.concatenate(preview_samples), .80)


if __name__ == "__main__":
    main()
