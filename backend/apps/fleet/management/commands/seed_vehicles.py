from django.core.management.base import BaseCommand

from apps.fleet.models import Vehicle

DRIVER_NAMES: tuple[str, ...] = (
    "Айдар Нургалиев",
    "Данияр Сатыбалдин",
    "Еркебулан Толеубеков",
    "Алия Жаксылыкова",
    "Асем Калиева",
    "Нуржан Бекенов",
    "Тимур Оразбаев",
    "Руслан Абдрахманов",
    "Сергей Иванов",
    "Артем Коваленко",
    "Алексей Петров",
    "Илья Смирнов",
    "Виктор Кузнецов",
    "Марина Попова",
    "Ольга Васильева",
    "Евгений Соколов",
    "Жанар Ахметова",
    "Ерлан Жуматаев",
    "Бекзат Иманов",
    "Кайрат Муратов",
)


class Command(BaseCommand):
    help = "Create default 20 vehicles for simulator."

    def handle(self, *args, **options) -> None:
        """Заполняет парк стартовыми машинами для Алматы.

        Простая сид-команда: 20 машин, локальные имена и номера формата 123AAA02.
        """
        for vehicle_number in range(1, 21):
            device_id = f"device-{vehicle_number:03d}"
            number_block = 100 + vehicle_number
            letter_block = chr(64 + ((vehicle_number - 1) % 26) + 1) * 3
            vehicle, _ = Vehicle.objects.get_or_create(device_id=device_id)
            vehicle.license_plate = f"{number_block}{letter_block}02"
            vehicle.driver_name = DRIVER_NAMES[vehicle_number - 1]
            vehicle.save(update_fields=["license_plate", "driver_name"])
        self.stdout.write(self.style.SUCCESS("Vehicles seeded."))
