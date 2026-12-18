"""Cinder, the basement cat, as a pygame app."""

from __future__ import annotations

import json
import random
from pathlib import Path

import pygame

from cinder_pygame import audio
from cinder_pygame.frame import App, Frame
from cinder_pygame.sim import create_game, advance, death_line, step
from cinder_pygame.view import INK, CREAM, CREAM_DIM, ORANGE, Art, draw_card, draw_hud, draw_world

SAVE = Path.home() / ".cinder-best.json"
WIDTH, HEIGHT = 960, 688
HUD = 48


def read_best() -> dict:
    try:
        data = json.loads(SAVE.read_text())
        return {"score": int(data.get("score") or 0), "floor": int(data.get("floor") or 0)}
    except (OSError, ValueError, TypeError):
        return {"score": 0, "floor": 0}


def write_best(score: int, floor: int) -> dict:
    prev = read_best()
    nxt = {"score": max(prev["score"], score), "floor": max(prev["floor"], floor)}
    try:
        SAVE.write_text(json.dumps(nxt))
    except OSError:
        pass
    return nxt


def card_button_rects(screen: pygame.Surface, count: int) -> list[pygame.Rect]:
    card = pygame.Rect(0, 0, 460, 280)
    card.center = screen.get_rect().center
    y = card.bottom - 36 - 48 * count
    return [pygame.Rect(card.x + 36, y + i * 52, card.w - 72, 44) for i in range(count)]


def held_axis() -> tuple[float, float]:
    keys = pygame.key.get_pressed()
    x = float((keys[pygame.K_d] or keys[pygame.K_RIGHT]) - (keys[pygame.K_a] or keys[pygame.K_LEFT]))
    y = float((keys[pygame.K_s] or keys[pygame.K_DOWN]) - (keys[pygame.K_w] or keys[pygame.K_UP]))
    return x, y


class MenuFrame(Frame):
    def __init__(self, best: dict):
        self.best = best
        self.art: Art | None = None

    def enter(self, app: App) -> None:
        super().enter(app)
        if self.art is None:
            self.art = Art()

    def on_event(self, event: pygame.event.Event) -> None:
        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1:
            button = pygame.Rect(0, 0, 220, 48)
            button.center = (WIDTH // 2, 230 + 26 * 9 + 28)
            if button.collidepoint(event.pos):
                self.app.set_frame(PlayFrame(self.best))
        elif event.type == pygame.KEYDOWN and event.key in (pygame.K_RETURN, pygame.K_SPACE):
            self.app.set_frame(PlayFrame(self.best))
        elif event.type == pygame.KEYDOWN and event.key == pygame.K_m:
            audio.muted = not audio.muted

    def draw(self, screen: pygame.Surface) -> None:
        art = self.art
        screen.fill(INK)
        title = art.font.render("CINDER", True, CREAM)
        screen.blit(title, (screen.get_width() // 2 - title.get_width() // 2, 150))
        lines = [
            "An orange cat gets health by eating cement.",
            "Rebar does not care about your teeth.",
            "Hecklers, sunlight, potatoes, and spiders.",
            "",
            "WASD or arrows. Hold into pale cement to chew.",
            "Eat the quota, then stand on the hatch.",
            "",
            f"Best  {self.best['score']}    floor {self.best['floor']}",
            "Enter to start.  M mute.  Esc pause.",
        ]
        y = 230
        for line in lines:
            text = art.small.render(line, True, CREAM_DIM)
            screen.blit(text, (screen.get_width() // 2 - text.get_width() // 2, y))
            y += 26
        button = pygame.Rect(0, 0, 220, 48)
        button.center = (screen.get_width() // 2, y + 28)
        pygame.draw.rect(screen, ORANGE, button, border_radius=24)
        label = art.hud.render("Start", True, INK)
        screen.blit(label, label.get_rect(center=button.center))


class PlayFrame(Frame):
    def __init__(self, best: dict, seed: int | None = None):
        self.best = best
        self.seed = seed if seed is not None else random.randrange(0x7FFFFFFF)
        self.sim = None
        self.paused = False
        self.art: Art | None = None

    def enter(self, app: App) -> None:
        super().enter(app)
        if self.art is None:
            self.art = Art()
        if self.sim is None:
            self.sim = create_game(self.seed)

    def on_event(self, event: pygame.event.Event) -> None:
        if event.type == pygame.MOUSEBUTTONDOWN and event.button == 1 and self.app:
            if self.sim.status == "dead":
                rects = card_button_rects(self.app.screen, 2)
                if rects[0].collidepoint(event.pos):
                    self.app.set_frame(PlayFrame(self.best))
                elif rects[1].collidepoint(event.pos):
                    self.app.set_frame(MenuFrame(self.best))
            elif self.sim.status == "clear":
                rects = card_button_rects(self.app.screen, 2)
                if rects[0].collidepoint(event.pos):
                    advance(self.sim)
                    self.paused = False
                elif rects[1].collidepoint(event.pos):
                    self.app.set_frame(MenuFrame(self.best))
            elif self.paused:
                rects = card_button_rects(self.app.screen, 1)
                if rects[0].collidepoint(event.pos):
                    self.paused = False
            return
        if event.type != pygame.KEYDOWN:
            return
        if event.key == pygame.K_m:
            audio.muted = not audio.muted
            return
        if event.key == pygame.K_ESCAPE and self.sim.status == "play":
            self.paused = not self.paused
            return
        if self.sim.status == "dead":
            if event.key in (pygame.K_RETURN, pygame.K_SPACE):
                self.app.set_frame(PlayFrame(self.best))
            elif event.key == pygame.K_ESCAPE:
                self.app.set_frame(MenuFrame(self.best))
        elif self.sim.status == "clear":
            if event.key in (pygame.K_RETURN, pygame.K_SPACE):
                advance(self.sim)
                self.paused = False
            elif event.key == pygame.K_ESCAPE:
                self.app.set_frame(MenuFrame(self.best))
        elif self.paused and event.key in (pygame.K_RETURN, pygame.K_SPACE):
            self.paused = False

    def update(self, dt: float) -> None:
        sim = self.sim
        if self.paused or sim.status != "play":
            if sim.hit_stop > 0:
                sim.hit_stop = 0
            return
        if sim.hit_stop > 0:
            sim.hit_stop = max(0, sim.hit_stop - dt)
            return
        x, y = held_axis()
        step(sim, x, y, dt)
        for name in sim.events:
            audio.play(name)
        if sim.status in ("dead", "clear"):
            self.best = write_best(sim.score, sim.floor)

    def draw(self, screen: pygame.Surface) -> None:
        art = self.art
        sim = self.sim
        view = pygame.Rect(0, HUD, screen.get_width(), screen.get_height() - HUD)
        draw_world(screen, art, sim, view, 1 / 60)
        pygame.draw.rect(screen, INK, pygame.Rect(0, 0, screen.get_width(), HUD))
        draw_hud(screen, art, sim)
        if self.paused and sim.status == "play":
            draw_card(screen, art, "PAUSED", "Hold still.", "Esc or Enter to keep chewing.", ["Resume"])
        elif sim.status == "dead":
            draw_card(
                screen,
                art,
                "OUT OF HEALTH",
                death_line(sim.death),
                f"Floor {sim.floor} · score {sim.score}. Cement was the only meal that put you back together.",
                ["Try again", "Menu"],
            )
        elif sim.status == "clear":
            draw_card(
                screen,
                art,
                f"FLOOR {sim.floor} CLEAR",
                f"+{sim.floor_bonus}",
                "The hatch opens onto a worse basement. Health and score come with you.",
                ["Deeper", "Menu"],
            )


def main() -> None:
    audio.init()
    app = App((WIDTH, HEIGHT), "CINDER")
    app.set_frame(MenuFrame(read_best()))
    app.run()


if __name__ == "__main__":
    main()
